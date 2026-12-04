'use client';

import { getDocs, limit, orderBy, query, startAfter, type DocumentData, type DocumentSnapshot, type QuerySnapshot } from 'firebase/firestore';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { useUid } from '@/features/auth/session';
import { messagesCol, toMessage } from '@/features/chat/repository';
import { systemText } from '@/features/chat/system-text';
import { displayNameOf, loadProfile, useProfileCache } from '@/features/profile/profiles';
import { LIMITS } from '@/lib/constants';
import { toast, toastError } from '@/stores/toast';
import type { ConversationState, Message } from '@/types/models';
import { asText, exportFileName, toExport } from './export-format';

const PAGE = 100;
const SIZES = [200, 1000, LIMITS.exportMessages] as const;

function save(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Reads recent history a page at a time, up to a chosen limit, with the signed-in
 * person's own access, and builds the file on this device. Nothing is sent anywhere.
 */
export function ExportDialog({ cid, title, state, onClose }: { cid: string; title: string; state: ConversationState; onClose: () => void }) {
  const uid = useUid();
  const [format, setFormat] = useState<'txt' | 'json'>('txt');
  const [max, setMax] = useState<number>(SIZES[0]);
  const [read, setRead] = useState<number | null>(null);
  const cancelled = useRef(false);

  const close = () => { cancelled.current = true; onClose(); };

  const run = async () => {
    cancelled.current = false;
    setRead(0);
    try {
      const messages: Message[] = [];
      let cursor: DocumentSnapshot | null = null;
      let complete = false;
      while (messages.length < max) {
        const size = Math.min(PAGE, max - messages.length);
        const page: QuerySnapshot<DocumentData> = await getDocs(query(
          messagesCol(cid), orderBy('createdAt', 'desc'), ...(cursor ? [startAfter(cursor)] : []), limit(size),
        ));
        if (cancelled.current) return;
        if (page.metadata.fromCache) throw Object.assign(new Error('Connect to the internet to export.'), { name: 'ClientError' });
        messages.push(...page.docs.map(toMessage));
        cursor = page.docs.at(-1) ?? cursor;
        setRead(messages.length);
        const oldest = messages.at(-1);
        // Nothing older can be included once history is exhausted or was cleared.
        if (page.docs.length < size || (state.clearedAt && oldest && oldest.createdAt <= state.clearedAt)) { complete = true; break; }
      }
      const people = [...new Set(messages.flatMap((m) => [m.senderId, m.system?.targetId ?? m.senderId]))];
      await Promise.all(people.map((id) => loadProfile(id)));
      if (cancelled.current) return;
      const profiles = useProfileCache.getState().byId;
      const file = toExport(messages, {
        conversation: title, state, complete,
        nameOf: (id) => (id === uid ? 'Me' : displayNameOf(profiles[id])),
        textOf: (m) => (m.type === 'system' ? systemText(m, uid, profiles) : m.text),
      });
      if (format === 'txt') save(exportFileName(title, 'txt'), 'text/plain;charset=utf-8', asText(file));
      else save(exportFileName(title, 'json'), 'application/json', `${JSON.stringify(file, null, 2)}\n`);
      toast(`Exported ${file.messages.length} messages`);
      onClose();
    } catch (e) {
      toastError(e, "Couldn't export this conversation.");
      setRead(null);
    }
  };

  const busy = read !== null;
  const chip = 'flex h-9 flex-1 cursor-pointer items-center justify-center rounded-full text-[13.5px] font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-text';
  return (
    <Dialog open onClose={close} title="Export conversation"
      footer={<><Button variant="ghost" size="sm" onClick={close}>Cancel</Button><Button size="sm" loading={busy} onClick={() => void run()}>Export</Button></>}>
      <fieldset disabled={busy}>
        <legend className="mb-1.5 text-[13px] font-semibold text-muted">Format</legend>
        <div className="flex gap-1 rounded-full bg-hover p-[3px]">
          {(['txt', 'json'] as const).map((f) => (
            <label key={f} className={`${chip} ${format === f ? 'bg-surface shadow-bubble' : 'text-muted'}`}>
              <input type="radio" name="export-format" className="sr-only" checked={format === f} onChange={() => setFormat(f)} />
              {f === 'txt' ? 'Readable text' : 'JSON'}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy} className="mt-3">
        <legend className="mb-1.5 text-[13px] font-semibold text-muted">How far back</legend>
        <div className="flex gap-1 rounded-full bg-hover p-[3px]">
          {SIZES.map((size) => (
            <label key={size} className={`${chip} ${max === size ? 'bg-surface shadow-bubble' : 'text-muted'}`}>
              <input type="radio" name="export-size" className="sr-only" checked={max === size} onChange={() => setMax(size)} />
              Last {size.toLocaleString()}
            </label>
          ))}
        </div>
      </fieldset>
      <p className="mt-3 text-[13px] text-faint">
        The file holds names, times and message text. Attachments are listed by name only, without links. Deleted messages and anything you removed from your view are left out.
        The file is not encrypted, and it includes what other people wrote, so keep it somewhere private.
      </p>
      {busy && <p role="status" className="mt-2 text-[13.5px] tabular-nums">Reading history… {read} messages</p>}
    </Dialog>
  );
}
