// Owner maintenance tool (not part of the app or its build). Nothing runs it by itself.
//
// Profiles made before the "Appear in search" setting have no `discoverable` field, so
// username search leaves them out. The app fills it in when the owner next signs in; this
// does the same for accounts that haven't returned. It uses the app's own rule
// (settleProfileDefaults): only a missing value is filled, a value already set, including
// false, is never changed, and people who limited who can reach them stay out of search.
//
// Preview (changes nothing):  npm run migrate:profiles
// Fill in what was found:     npm run migrate:profiles -- --apply
import { FieldPath } from 'firebase-admin/firestore';
import { adminDb } from '@/server/firebase-admin';
import { legacyDiscoverable, settleProfileDefaults } from '@/server/services/profiles';

const PAGE = 200;

interface Tally { seen: number; set: number; toFindable: number; toHidden: number }

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply');
  const db = adminDb();
  const tally: Tally = { seen: 0, set: 0, toFindable: 0, toHidden: 0 };
  let after: string | null = null;
  for (;;) {
    let query = db.collection('publicProfiles').orderBy(FieldPath.documentId()).limit(PAGE);
    if (after) query = query.startAfter(after);
    const page = await query.get();
    for (const profile of page.docs) {
      tally.seen += 1;
      if (typeof profile.data().discoverable === 'boolean') { tally.set += 1; continue; }
      // The preview reads what the transaction would read; --apply re-checks inside it.
      const result = apply
        ? await settleProfileDefaults(profile.id)
        : { changed: true, discoverable: legacyDiscoverable((await db.collection('users').doc(profile.id).get()).data()?.preferences) };
      // The owner may have chosen in the meantime; that choice stands.
      if (!result.changed) tally.set += 1;
      else if (result.discoverable) tally.toFindable += 1;
      else tally.toHidden += 1;
    }
    if (page.size < PAGE) break;
    after = page.docs.at(-1)!.id;
  }
  const missing = tally.toFindable + tally.toHidden;
  console.info(`Project ${process.env.FIREBASE_ADMIN_PROJECT_ID ?? '(emulator)'}: ${tally.seen} profile(s), ${tally.set} already set, ${missing} missing.`);
  console.info(`Missing ones ${apply ? 'were' : 'would be'} set to findable: ${tally.toFindable}, kept out of search: ${tally.toHidden}.`);
  console.info(apply ? 'Done. Running it again changes nothing.' : 'Preview only. Add --apply to write.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Migration failed.');
  process.exit(1);
});
