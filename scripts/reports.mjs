// Review of user reports, for the project owner only. Reports are closed to every
// signed-in account; this reads them with the Admin credentials.
//
//   node --env-file=.env.local scripts/reports.mjs                   open reports
//   node --env-file=.env.local scripts/reports.mjs list --all        include resolved ones
//   node --env-file=.env.local scripts/reports.mjs show <id>         one report in full
//   node --env-file=.env.local scripts/reports.mjs resolve <id> "what was done"
//   node --env-file=.env.local scripts/reports.mjs prune --days 180  preview old resolved reports
//   ...add --apply to delete them
//
// The output contains reported content: don't paste it into tickets or chat tools.
import { connect } from './lib/admin.mjs';

const [command = 'list', ...rest] = process.argv.slice(2);
const flag = (name) => rest.includes(name);
const value = (name, fallback) => (rest.indexOf(name) >= 0 ? rest[rest.indexOf(name) + 1] : fallback);

const { db, projectId } = connect();
const col = db.collection('reports');
const when = (t) => t?.toDate().toISOString().slice(0, 16).replace('T', ' ') ?? '?';
// Reported text can contain anything; keep it from controlling the terminal.
const printable = (text) => String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
const line = (d) => {
  const r = d.data();
  return `${d.id.slice(0, 12)}  ${when(r.createdAt)}  ${r.status.padEnd(8)}  ${r.targetType.padEnd(7)}  ${r.reason.padEnd(13)}  @${printable(r.targetUsername ?? r.targetUserId)}`;
};

async function find(prefix) {
  if (!/^[a-f0-9]{8,64}$/.test(prefix ?? '')) throw new Error('Give at least the first 8 characters of a report ID.');
  const found = await col.orderBy('__name__').startAt(prefix).endAt(`${prefix}\uf8ff`).limit(2).get();
  if (found.size !== 1) throw new Error(found.size ? 'More than one report starts with that.' : 'No such report.');
  return found.docs[0];
}

try {
  console.log(`Project: ${projectId}\n`);
  if (command === 'list') {
    // Newest 200; filtering here avoids needing a composite index.
    const page = await col.orderBy('createdAt', 'desc').limit(200).get();
    const shown = page.docs.filter((d) => flag('--all') || d.data().status === 'open');
    shown.forEach((d) => console.log(line(d)));
    console.log(`\n${shown.length} shown, from the newest ${page.size}.`);
  } else if (command === 'show') {
    const doc = await find(rest[0]);
    const r = doc.data();
    console.log(line(doc));
    console.log(`Reporter: ${r.reporterId}\nReported account: ${r.targetUserId}`);
    if (r.details) console.log(`Reporter's note: ${printable(r.details)}`);
    if (r.profile) console.log(`Profile: ${printable(r.profile.displayName)} (@${printable(r.profile.username)})\nAbout: ${printable(r.profile.bio)}`);
    if (r.message) {
      console.log(`Conversation: ${r.conversationId} (${r.conversationType}), message ${r.messageId}`);
      console.log(`Sent: ${when(r.message.sentAt)}${r.message.deleted ? ' (already deleted when reported)' : ''}`);
      console.log(`Type: ${r.message.type}${r.message.attachmentName ? `, file ${printable(r.message.attachmentName)}` : ''}`);
      console.log(`Text: ${printable(r.message.text)}`);
    }
    if (r.resolution) console.log(`Resolution: ${printable(r.resolution)} (${when(r.resolvedAt)})`);
  } else if (command === 'resolve') {
    const doc = await find(rest[0]);
    const note = rest.slice(1).join(' ').slice(0, 500);
    if (!note) throw new Error('Add a short note saying what was done.');
    await doc.ref.update({ status: 'resolved', resolution: note, resolvedAt: new Date() });
    console.log('Marked as resolved.');
  } else if (command === 'prune') {
    const days = Number(value('--days', '180'));
    if (!Number.isFinite(days) || days < 30) throw new Error('--days must be 30 or more.');
    const cutoff = Date.now() - days * 24 * 60 * 60_000;
    const page = await col.where('status', '==', 'resolved').limit(500).get();
    const old = page.docs.filter((d) => (d.data().resolvedAt?.toMillis() ?? Infinity) < cutoff);
    if (!flag('--apply')) {
      console.log(`${old.length} resolved report(s) older than ${days} days would be deleted. Add --apply to delete them.`);
    } else {
      const batch = db.batch();
      old.forEach((d) => batch.delete(d.ref));
      await batch.commit();
      console.log(`Deleted ${old.length}.`);
    }
  } else {
    throw new Error(`Unknown command: ${command}`);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
