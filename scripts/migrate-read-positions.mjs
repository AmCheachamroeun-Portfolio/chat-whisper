// Owner maintenance tool (not part of the app or its build). Nothing runs it by itself.
//
// Read positions once lived in member records, which every member can read. The app
// moves its own as people use it. This finishes the job for accounts that haven't
// returned: the position is copied to the private record and removed from the old one.
//
// Preview (changes nothing):  node --env-file=.env.local scripts/migrate-read-positions.mjs
// Move what was found:        node --env-file=.env.local scripts/migrate-read-positions.mjs --apply
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { connect } from './lib/admin.mjs';

const PAGE = 200;
const apply = process.argv.includes('--apply');
const { db, projectId } = connect();

let seen = 0;
let found = 0;
let after = null;
for (;;) {
  let query = db.collectionGroup('members').orderBy('uid').limit(PAGE);
  if (after) query = query.startAfter(after);
  const page = await query.get();
  for (const member of page.docs) {
    const data = member.data();
    if (!('readCount' in data) && !('lastReadAt' in data)) continue;
    found += 1;
    if (!apply) continue;
    const conversation = member.ref.parent.parent;
    const state = db.collection('users').doc(data.uid).collection('readStates').doc(conversation.id);
    await db.runTransaction(async (tx) => {
      const [parent, held] = await tx.getAll(conversation, state);
      const count = parent.data()?.messageCount;
      if (!held.exists && typeof count === 'number') {
        tx.create(state, {
          readCount: Math.min(typeof data.readCount === 'number' ? data.readCount : count, count),
          lastReadAt: data.lastReadAt instanceof Timestamp ? data.lastReadAt : Timestamp.fromMillis(0),
        });
      }
      tx.update(member.ref, { readCount: FieldValue.delete(), lastReadAt: FieldValue.delete() });
    });
  }
  seen += page.size;
  if (page.size < PAGE) break;
  after = page.docs.at(-1);
}
console.log(`Project ${projectId}: ${found} of ${seen} member record(s) hold an old read position.`);
console.log(apply ? 'Moved.' : 'Preview only. Add --apply to move them.');
