'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Spinner } from '@/components/ui/spinner';
import { resetDrafts, saveDraft, useDrafts } from '@/features/chat/drafts';
import { discard, localStore, useOutbox } from '@/features/chat/outbox';
import { cachedMessages } from '@/features/chat/repository';
import { removeCustomWallpaper } from '@/features/conversations/chat-wallpaper';
import { useEntries } from '@/features/conversations/workspace';
import { toast, toastError } from '@/stores/toast';
import { formatBytes } from '@/utils/format';
import { appFileBytes, clearAppFiles, clearMessageCache } from './device-data';
import { Toggle } from './preference-toggle';
import { Group, SettingsPage } from './settings-nav';

interface Measured {
  total: number | null;
  quota: number | null;
  appFiles: number;
  wallpapers: Record<string, number>;
  files: Record<string, number>;
  persistent: boolean;
}

async function measure(): Promise<Measured> {
  const store = await localStore();
  const [estimate, appFiles, pictures, files] = await Promise.all([
    navigator.storage?.estimate().catch(() => null) ?? null,
    appFileBytes().catch(() => 0),
    store.listWallpapers().catch(() => []),
    store.listFiles().catch(() => []),
  ]);
  return {
    total: estimate?.usage ?? null,
    quota: estimate?.quota ?? null,
    appFiles,
    wallpapers: Object.fromEntries(pictures.map((p) => [p.key, p.image.size])),
    files: Object.fromEntries(files.map((f) => [f.conversationId, f.size])),
    persistent: store.persistent,
  };
}

const bytesOf = (text: string) => new TextEncoder().encode(text).length;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const Line = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="flex items-baseline justify-between gap-4 py-2.5">
    <dt className="min-w-0 text-[14px]">{label}{note && <span className="block text-[12.5px] text-faint">{note}</span>}</dt>
    <dd className="shrink-0 text-[14px] text-muted tabular-nums">{value}</dd>
  </div>
);

const Action = ({ title, body, label, onClick }: { title: string; body: string; label: string; onClick: () => void }) => (
  <div className="py-3.5">
    <p className="font-medium">{title}</p>
    <p className="mt-0.5 text-[13.5px] text-faint">{body}</p>
    <Button variant="secondary" size="sm" className="mt-2.5" onClick={onClick}>{label}</Button>
  </div>
);

export function StorageSettings() {
  const unsent = useOutbox((s) => s.items);
  const drafts = useDrafts();
  const written = Object.entries(drafts).filter(([, text]) => text.trim());
  const [measured, setMeasured] = useState<Measured | null>(null);
  const [confirm, setConfirm] = useState<'messages' | 'files' | 'mine' | null>(null);
  const [busy, setBusy] = useState(false);
  const [stuck, setStuck] = useState('');

  const refresh = useCallback(() => measure().then(setMeasured, () => {}), []);
  useEffect(() => { void refresh(); }, [refresh]);

  const wallpaperBytes = Object.values(measured?.wallpapers ?? {}).reduce((a, b) => a + b, 0);
  const fileCount = Object.keys(measured?.files ?? {}).length;
  const fileBytes = Object.values(measured?.files ?? {}).reduce((a, b) => a + b, 0);
  const textBytes = written.reduce((a, [, text]) => a + bytesOf(text), 0) + unsent.reduce((a, i) => a + bytesOf(i.text), 0);
  const other = measured?.total != null ? Math.max(0, measured.total - measured.appFiles - wallpaperBytes - fileBytes - textBytes) : null;

  const run = async () => {
    setBusy(true);
    try {
      if (confirm === 'messages') {
        await clearMessageCache();
        window.location.reload();
        return;
      }
      if (confirm === 'files') {
        await clearAppFiles();
        toast('App files cleared');
      } else {
        written.forEach(([cid]) => saveDraft(cid, ''));
        for (const item of unsent) await discard(item.id);
        const store = await localStore();
        for (const cid of Object.keys(measured?.files ?? {})) await store.removeFile(cid);
        toast('Drafts and unsent messages removed');
      }
      setConfirm(null);
      await refresh();
    } catch (e) {
      setConfirm(null);
      // Once the cache has been closed, only a reload brings the app back.
      if ((e as { code?: string }).code === 'cache_busy') { resetDrafts(); setStuck((e as Error).message); }
      else toastError(e, "Couldn't clear that.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsPage title="Media & storage">
      <Group title="Media">
        <Toggle name="autoLoadImages" label="Load photos automatically" description="Turn off to save data. Tap a photo to load it." />
      </Group>

      {stuck && (
        <div role="alert" className="rounded-[18px] bg-danger-soft px-4 py-3.5 text-[14px] text-danger">
          {stuck}
          <Button size="sm" variant="secondary" className="mt-2 block" onClick={() => window.location.reload()}>Reload</Button>
        </div>
      )}

      <Group title="On this device">
        {!measured ? <div className="flex justify-center py-6"><Spinner label="Measuring storage" /></div> : (
          <dl className="divide-y divide-line">
            <Line label="Total used by this site" note={measured.quota ? `Your browser allows about ${formatBytes(measured.quota)}.` : undefined}
              value={measured.total === null ? 'Unknown' : formatBytes(measured.total)} />
            <Line label="Cached conversations and other site data" note="An estimate. The browser doesn’t report it separately." value={other === null ? 'Unknown' : formatBytes(other)} />
            <Line label="Drafts" note={count(written.length, 'draft')} value={formatBytes(written.reduce((a, [, t]) => a + bytesOf(t), 0))} />
            <Line label="Unsent messages" note={count(unsent.length, 'message')} value={formatBytes(unsent.reduce((a, i) => a + bytesOf(i.text), 0))} />
            <Line label="Files waiting to be sent" note={`${count(fileCount, 'file')}, kept for up to 7 days`} value={formatBytes(fileBytes)} />
            <Line label="Your wallpaper pictures" note={count(Object.keys(measured.wallpapers).length, 'picture')} value={formatBytes(wallpaperBytes)} />
            <Line label="App files" value={formatBytes(measured.appFiles)} />
          </dl>
        )}
        {measured && !measured.persistent && <p role="status" className="pb-3.5 text-[13.5px] text-danger">Local storage is unavailable or full, so drafts and unsent messages last only until you close this tab.</p>}
      </Group>

      <ByConversation wallpapers={measured?.wallpapers ?? {}} files={measured?.files ?? {}} onChanged={refresh} />

      <Group title="Free up space">
        <div className="divide-y divide-line">
          <Action title="Cached messages" label="Clear cached messages…" onClick={() => setConfirm('messages')}
            body="Removes conversations saved for offline reading. They download again as you open them. Drafts, unsent messages, files waiting to be sent and wallpapers stay." />
          <Action title="App files" label="Clear app files…" onClick={() => setConfirm('files')}
            body="Removes the saved copy of the app’s own code and artwork. It is fetched again next time." />
          <Action title="Drafts and unsent messages" label="Remove them…" onClick={() => setConfirm('mine')}
            body="These exist only on this device. Removing them can’t be undone." />
        </div>
      </Group>
      <p className="text-[13px] text-faint">None of this deletes anything from the server or from other people. Photos and files you opened may also be held in your browser’s own cache, which you can clear in its settings.</p>

      <ConfirmDialog open={!!confirm} loading={busy} onClose={() => setConfirm(null)} onConfirm={() => void run()}
        title={confirm === 'messages' ? 'Clear cached messages?' : confirm === 'files' ? 'Clear app files?' : 'Remove drafts and unsent messages?'}
        confirmLabel={confirm === 'mine' ? 'Remove' : 'Clear'}
        body={confirm === 'messages' ? 'The app will reload. You’ll need a connection to read older conversations again.'
          : confirm === 'files' ? 'ChatWhisper may not open offline until it has been loaded again.'
          : <><strong className="text-danger">{count(written.length, 'draft')}, {count(unsent.length, 'unsent message')} and {count(fileCount, 'waiting file')} will be lost.</strong> Nothing already sent is affected.</>} />
    </SettingsPage>
  );
}

/** What this device holds for each conversation, counted only when asked. */
function ByConversation({ wallpapers, files, onChanged }: { wallpapers: Record<string, number>; files: Record<string, number>; onChanged: () => void }) {
  const entries = useEntries();
  const drafts = useDrafts();
  const unsent = useOutbox((s) => s.items);
  const [cached, setCached] = useState<Record<string, number> | null>(null);
  const [counting, setCounting] = useState(false);

  const show = async () => {
    setCounting(true);
    const pairs = await Promise.all(entries.map(async (e) => [e.conversation.id, (await cachedMessages(e.conversation.id).catch(() => [])).length] as const));
    setCached(Object.fromEntries(pairs));
    setCounting(false);
  };

  const rows = cached === null ? [] : entries
    .map((e) => {
      const id = e.conversation.id;
      return { id, title: e.title, messages: cached[id] ?? 0, draft: !!drafts[id]?.trim(), unsent: unsent.filter((i) => i.conversationId === id).length, picture: wallpapers[id], file: files[id] };
    })
    .filter((r) => r.messages || r.draft || r.unsent || r.picture !== undefined || r.file !== undefined)
    .sort((a, b) => b.messages - a.messages);

  return (
    <Group title="By conversation">
      <div className="py-3.5">
        {cached === null ? (
          <Button variant="secondary" size="sm" loading={counting} onClick={() => void show()}>Show what’s saved</Button>
        ) : rows.length === 0 ? <p className="text-[13.5px] text-faint">Nothing is saved for any conversation.</p> : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id} className="py-2.5">
                <p className="truncate font-medium">{r.title}</p>
                <p className="text-[13px] text-faint">
                  {[count(r.messages, 'cached message'), r.draft && 'a draft', r.unsent > 0 && count(r.unsent, 'unsent message'), r.file !== undefined && `a waiting file ${formatBytes(r.file)}`, r.picture !== undefined && `wallpaper ${formatBytes(r.picture)}`].filter(Boolean).join(', ')}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {r.draft && <Button variant="ghost" size="sm" aria-label={`Remove the draft for ${r.title}`} onClick={() => saveDraft(r.id, '')}>Remove draft</Button>}
                  {r.file !== undefined && <Button variant="ghost" size="sm" aria-label={`Remove the waiting file for ${r.title}`} onClick={() => void localStore().then((s) => s.removeFile(r.id)).then(onChanged, (e) => toastError(e))}>Remove file</Button>}
                  {r.picture !== undefined && <Button variant="ghost" size="sm" aria-label={`Remove the wallpaper picture for ${r.title}`} onClick={() => void removeCustomWallpaper(r.id).then(onChanged, (e) => toastError(e))}>Remove picture</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[12.5px] text-faint">Cached messages can only be removed all at once. To empty one conversation from your view, use “Clear history for me” in its details.</p>
      </div>
    </Group>
  );
}
