import 'server-only';
import { FieldValue, Timestamp, type Transaction } from 'firebase-admin/firestore';
import { storedPreview } from '@/features/chat/model';
import { directConversationId, LIMITS } from '@/lib/constants';
import { ApiError, forbidden, notFound } from '../errors';
import { adminDb } from '../firebase-admin';
import { drainMirrorRepairs, syncMembership } from '../mirror';
import {
  advanceIfCaughtUp, blockRef, contactRef, conversationRef, newConversation, newMember, newReadState, notify,
  noticeRef, profileRef, readStateRef, userRef,
} from './shared';

/**
 * Contact requests, which double as message requests: a person who only accepts
 * chats from contacts is reached by asking first, and the note sent with the
 * request becomes the first message if they accept. Only the server writes them.
 */
const requestRef = (from: string, to: string) => adminDb().collection('contactRequests').doc(`${from}_${to}`);
/** Remembers a "no" for a while, so declining is not undone by asking again. */
const cooldownRef = (from: string, to: string) => adminDb().collection('requestCooldowns').doc(`${from}_${to}`);

const COOLDOWN_MS = 30 * 24 * 60 * 60_000;

/** The notification a request leaves for the person it was sent to. One per sender, so it can never stack. */
export const requestNoticeId = (from: string) => `request_${from}`;

// Deliberately the same wording whoever blocked whom.
const unavailable = () => forbidden("You can't send a request to this person.");

export type SendOutcome = 'sent' | 'connected';

export async function sendRequest(uid: string, targetId: string, note: string): Promise<{ status: SendOutcome }> {
  if (uid === targetId) throw new ApiError(400, "You can't send a request to yourself.", 'invalid');
  const status = await adminDb().runTransaction(async (tx) => {
    const [me, target, iBlocked, theyBlocked, mine, reverse, account, theirContact, cooldown] = await tx.getAll(
      profileRef(uid), profileRef(targetId), blockRef(uid, targetId), blockRef(targetId, uid),
      requestRef(uid, targetId), requestRef(targetId, uid), userRef(targetId), contactRef(targetId, uid),
      cooldownRef(uid, targetId),
    );
    if (!me!.exists || !target!.exists) throw notFound('That person is not available.');
    if (iBlocked!.exists || theyBlocked!.exists) throw unavailable();
    // They already asked you: asking back is the same as saying yes.
    if (reverse!.exists) return 'accept' as const;
    // They have already added you, so there is nothing to ask for.
    if (theirContact!.exists) {
      tx.set(contactRef(uid, targetId), { addedAt: FieldValue.serverTimestamp(), connected: true });
      if (mine!.exists) tx.delete(mine!.ref);
      return 'connected' as const;
    }
    if (mine!.exists) return 'sent' as const; // idempotent retry
    if (account!.data()?.preferences?.allowRequests === false) {
      throw forbidden("This person isn't accepting new requests.");
    }
    if ((cooldown!.data()?.until?.toMillis() ?? 0) > Date.now()) {
      throw new ApiError(409, "You can't send this person another request yet.", 'request_cooldown');
    }
    const outgoing = await tx.get(
      adminDb().collection('contactRequests').where('from', '==', uid).limit(LIMITS.outgoingRequests),
    );
    if (outgoing.size >= LIMITS.outgoingRequests) {
      throw new ApiError(409, 'You have too many requests waiting. Cancel some before sending more.', 'too_many_requests');
    }
    tx.create(requestRef(uid, targetId), {
      from: uid, to: targetId, participants: [uid, targetId], note, createdAt: FieldValue.serverTimestamp(),
    });
    // A request people can answer from their notifications; only requests ever notify, never saving a contact.
    notify(tx, targetId, { type: 'request_received', conversationId: '', conversationName: '', actorId: uid }, requestNoticeId(uid));
    return 'sent' as const;
  });
  if (status !== 'accept') return { status };
  await acceptRequest(uid, targetId);
  return { status: 'connected' };
}

/** Adds each person to the other's contacts and opens their conversation. Safe to repeat. */
export async function acceptRequest(uid: string, fromId: string) {
  const cid = directConversationId(uid, fromId);
  const ref = conversationRef(cid);
  const members = [uid, fromId].sort();

  const outcome = await adminDb().runTransaction(async (tx) => {
    const [request, mine, me, from, iBlocked, theyBlocked, existing, sender, senderRead, myContact, notice] = await tx.getAll(
      requestRef(fromId, uid), requestRef(uid, fromId), profileRef(uid), profileRef(fromId),
      blockRef(uid, fromId), blockRef(fromId, uid), ref, ref.collection('members').doc(fromId),
      readStateRef(fromId, cid), contactRef(uid, fromId), noticeRef(uid, requestNoticeId(fromId)),
    );
    if (!request!.exists) {
      // A repeated request after a successful one.
      if (existing!.exists && myContact!.exists) return { created: false };
      throw notFound('That request is no longer there.');
    }
    const drop = () => {
      tx.delete(request!.ref);
      if (mine!.exists) tx.delete(mine!.ref);
    };
    if (iBlocked!.exists || theyBlocked!.exists || !me!.exists || !from!.exists) {
      drop();
      if (notice!.exists) tx.delete(notice!.ref);
      return { refused: true as const };
    }

    drop();
    if (notice!.exists) tx.update(notice!.ref, { read: true, outcome: 'accepted' });
    tx.delete(cooldownRef(fromId, uid));
    tx.delete(cooldownRef(uid, fromId));
    // `connected` marks contacts made by an accepted request, as opposed to ones someone saved privately.
    tx.set(contactRef(uid, fromId), { addedAt: FieldValue.serverTimestamp(), connected: true });
    tx.set(contactRef(fromId, uid), { addedAt: FieldValue.serverTimestamp(), connected: true });

    const note = String(request!.data()!.note ?? '');
    const created = !existing!.exists;
    // A conversation one side has left, or that is locked, takes no new messages.
    const writable = created || (!existing!.data()!.locked && existing!.data()!.memberIds.length === 2);
    const summary = note && writable ? writeNote(tx, cid, fromId, note) : null;
    if (created) {
      tx.create(ref, {
        ...newConversation({ type: 'direct', memberIds: members, createdBy: fromId }),
        ...(summary ? { lastMessage: summary, messageCount: 1 } : {}),
      });
      for (const id of members) tx.create(ref.collection('members').doc(id), newMember(id, 'member'));
      tx.create(readStateRef(fromId, cid), newReadState(summary ? 1 : 0));
      tx.create(readStateRef(uid, cid), newReadState(0));
    } else if (summary) {
      tx.update(ref, {
        lastMessage: summary, messageCount: FieldValue.increment(1), lastActivityAt: FieldValue.serverTimestamp(),
      });
      advanceIfCaughtUp(
        tx, readStateRef(fromId, cid), senderRead!.data(), sender!.data(), existing!.data()!.messageCount as number, 1,
      );
    }
    notify(tx, fromId, { type: 'request_accepted', conversationId: cid, conversationName: '', actorId: uid });
    return { created };
  });

  if ('refused' in outcome) throw notFound('That request is no longer there.');
  if (outcome.created) await syncMembership(cid, [], members);
  await drainMirrorRepairs();
  return { conversationId: cid };
}

/** Writes the request note as the requester's message and returns the conversation summary for it. */
function writeNote(tx: Transaction, cid: string, senderId: string, note: string) {
  const message = conversationRef(cid).collection('messages').doc();
  tx.create(message, {
    senderId, type: 'text', text: note, createdAt: Timestamp.now(), editedAt: null, deletedAt: null,
    replyTo: null, forwarded: false, attachment: null, reactions: {},
  });
  return { id: message.id, senderId, type: 'text', text: storedPreview('text', note) };
}

/**
 * The sender is not told; they simply can't ask again for a while. The person who declined keeps
 * the notification, marked as declined, so the screen still says what happened.
 */
export async function declineRequest(uid: string, fromId: string) {
  await adminDb().runTransaction(async (tx) => {
    const [request, notice] = await tx.getAll(requestRef(fromId, uid), noticeRef(uid, requestNoticeId(fromId)));
    if (!request!.exists) return;
    tx.delete(request!.ref);
    if (notice!.exists) tx.update(notice!.ref, { read: true, outcome: 'declined' });
    tx.set(cooldownRef(fromId, uid), {
      participants: [fromId, uid], until: Timestamp.fromMillis(Date.now() + COOLDOWN_MS),
    });
  });
}

/** Only the sender's own request can be cancelled. The recipient's notification then says so and stops counting as unread. */
export async function cancelRequest(uid: string, toId: string) {
  await adminDb().runTransaction(async (tx) => {
    const [request, notice] = await tx.getAll(requestRef(uid, toId), noticeRef(toId, requestNoticeId(uid)));
    if (!request!.exists) return;
    tx.delete(request!.ref);
    if (notice!.exists) tx.update(notice!.ref, { read: true, outcome: 'cancelled' });
  });
}

/** Removes anything pending between two people, in either direction. */
export function deleteRequestsBetween(tx: Transaction, a: string, b: string) {
  tx.delete(requestRef(a, b));
  tx.delete(requestRef(b, a));
  tx.delete(noticeRef(b, requestNoticeId(a)));
  tx.delete(noticeRef(a, requestNoticeId(b)));
}

/** For account deletion: every request and remembered refusal naming this person. */
export async function deleteRequestsOf(uid: string) {
  for (const name of ['contactRequests', 'requestCooldowns']) {
    for (;;) {
      const page = await adminDb().collection(name).where('participants', 'array-contains', uid).limit(200).get();
      if (page.empty) break;
      const batch = adminDb().batch();
      page.docs.forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
}
