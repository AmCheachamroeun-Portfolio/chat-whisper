/**
 * Fictional demo data for the local Firebase Emulator Suite only.
 *
 *   npm run emulators        (first terminal)
 *   npm run seed             (second terminal)
 *   npm run dev:emulator     (third terminal)
 *
 * Every person here is invented and every address uses the reserved example.com domain.
 * The script refuses to run against anything but a local "demo-" project.
 */
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { previewText } from '@/features/chat/model';
import { directConversationId } from '@/lib/constants';
import { adminAuth, adminDb } from '@/server/firebase-admin';
import { openDirectConversation } from '@/server/services/conversations';
import { createGroup, groupAction } from '@/server/services/groups';
import { createProfile } from '@/server/services/profiles';
import type { UserMessageType } from '@/types/models';

const PASSWORD = 'demo-pass-1'; // Emulator-only accounts; this opens nothing real.

const PEOPLE = [
  { uid: 'demo-sophea', username: 'sophea', displayName: 'Sophea Chan', bio: 'Designing calm things.' },
  { uid: 'demo-mina', username: 'mina_o', displayName: 'Mina Okafor', bio: 'Photographer. Early riser.' },
  { uid: 'demo-dara', username: 'dara_sok', displayName: 'Dara Sok', bio: 'Maps and trails.' },
  { uid: 'demo-jonas', username: 'jonas_l', displayName: 'Jonas Lindqvist', bio: '' },
  { uid: 'demo-amara', username: 'amara_d', displayName: 'Amara Diallo', bio: 'Reading, mostly.' },
] as const;

const [SOPHEA, MINA, DARA, JONAS, AMARA] = PEOPLE.map((p) => p.uid) as [string, string, string, string, string];

function assertEmulator() {
  const local = (value: string | undefined) => /^(127\.0\.0\.1|localhost):\d+$/.test(value ?? '');
  const safe =
    local(process.env.FIRESTORE_EMULATOR_HOST) &&
    local(process.env.FIREBASE_AUTH_EMULATOR_HOST) &&
    local(process.env.FIREBASE_DATABASE_EMULATOR_HOST) &&
    process.env.FIREBASE_ADMIN_PROJECT_ID?.startsWith('demo-');
  if (!safe) throw new Error('Refusing to seed: this script only runs against local emulators. Use "npm run seed".');
}

type Line = [sender: string, minutesAgo: number, text: string, extra?: { type?: UserMessageType; reactions?: Record<string, string> }];

/** Appends backdated messages and leaves `unreadFor` that many messages behind. */
async function say(cid: string, lines: Line[], unreadFor: Record<string, number> = {}) {
  const db = adminDb();
  const ref = db.collection('conversations').doc(cid);
  const existing = (await ref.get()).data()!;
  // Messages created by the services (such as "created the group") must sort first.
  if (existing.messageCount > 0) {
    const system = await ref.collection('messages').get();
    const oldest = Math.max(...lines.map((l) => l[1])) + 5;
    await Promise.all(system.docs.map((d, i) => d.ref.update({ createdAt: Timestamp.fromMillis(Date.now() - (oldest - i) * 60_000) })));
  }
  const batch = db.batch();
  let last = { id: '', sender: '', type: 'text' as UserMessageType, text: '', at: Timestamp.now() };
  for (const [sender, minutesAgo, text, extra] of lines) {
    const message = ref.collection('messages').doc();
    const type = extra?.type ?? 'text';
    const at = Timestamp.fromMillis(Date.now() - minutesAgo * 60_000);
    batch.create(message, {
      senderId: sender, type, text, createdAt: at, editedAt: null, deletedAt: null,
      replyTo: null, forwarded: false, attachment: null, reactions: extra?.reactions ?? {},
    });
    last = { id: message.id, sender, type, text, at };
  }
  const total = existing.messageCount + lines.length;
  batch.update(ref, {
    messageCount: FieldValue.increment(lines.length),
    lastMessage: { id: last.id, senderId: last.sender, type: last.type, text: previewText(last.type, last.text) },
    lastActivityAt: last.at,
  });
  for (const uid of existing.memberIds as string[]) {
    const readCount = total - (unreadFor[uid] ?? 0);
    batch.set(db.collection('users').doc(uid).collection('readStates').doc(cid), { readCount, lastReadAt: last.at });
    // Only people who are fully caught up have read the latest message.
    if (readCount === total) batch.set(ref.collection('receipts').doc(uid), { lastReadAt: last.at });
  }
  await batch.commit();
}

async function main() {
  assertEmulator();
  const db = adminDb();
  if ((await db.collection('usernames').doc(PEOPLE[0].username).get()).exists) {
    console.log('Demo data is already there. Restart the emulators for a fresh copy.');
    return;
  }

  for (const person of PEOPLE) {
    const email = `${person.username.replace('_', '.')}@example.com`;
    await adminAuth().createUser({ uid: person.uid, email, password: PASSWORD, emailVerified: true, displayName: person.displayName });
    await createProfile(person.uid, email, { username: person.username, displayName: person.displayName, bio: person.bio });
  }

  await Promise.all([MINA, DARA, AMARA].map((id) =>
    db.collection('users').doc(SOPHEA).collection('contacts').doc(id).set({ addedAt: FieldValue.serverTimestamp() })));

  const { conversationId: hikers } = await createGroup(DARA, {
    name: 'Weekend hikers', description: 'Saturday walks, rain or shine.', memberIds: [SOPHEA, MINA, JONAS],
  });
  await groupAction(DARA, hikers, { action: 'setRole', memberId: SOPHEA, role: 'admin' });
  await say(hikers, [
    [MINA, 190, 'The forecast looks clear for Saturday. Early start?'],
    [SOPHEA, 188, 'Yes. Seven at the north gate works for me.', { reactions: { [DARA]: '👍', [MINA]: '👍' } }],
    [DARA, 118, 'I’ll bring the map.'],
    [JONAS, 90, 'I can drive if three of us want a lift.'],
    [MINA, 4, 'Perfect 🎒'],
  ], { [SOPHEA]: 2 });

  await openDirectConversation(SOPHEA, MINA);
  await say(directConversationId(SOPHEA, MINA), [
    [SOPHEA, 80, 'Did you get the photos from the ridge?'],
    [MINA, 52, 'I did. The one at sunrise is my favourite.'],
    [MINA, 51, 'Send me the original when you can.'],
  ], { [SOPHEA]: 2 });

  const { conversationId: studio } = await createGroup(SOPHEA, { name: 'Studio team', description: '', memberIds: [AMARA, JONAS] });
  await say(studio, [
    [AMARA, 430, 'Can someone share the latest draft?'],
    [SOPHEA, 400, 'Draft is in the folder.'],
  ]);

  await openDirectConversation(AMARA, SOPHEA);
  await say(directConversationId(SOPHEA, AMARA), [
    [SOPHEA, 6100, 'Lunch this week?'],
    [AMARA, 6000, 'See you on Thursday.'],
  ]);

  console.log(`\nDemo data created. Sign in with sophea@example.com (or any of the others) and the password "${PASSWORD}".\n`);
}

main().then(() => process.exit(0), (error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  if (!String(error).includes('Refusing')) console.error('Are the emulators running? Start them with "npm run emulators".');
  process.exit(1);
});
