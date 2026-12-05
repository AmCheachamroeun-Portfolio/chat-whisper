'use client';

import { Archive, ArchiveRestore, Bell, BellOff, Download, Eraser, Image as ImageIcon, MailOpen, Pin, PinOff } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/field';
import { useUid } from '@/features/auth/session';
import { clearHistory, setConversationState, type StatePatch } from '@/features/chat/repository';
import { toast, toastError } from '@/stores/toast';
import { ExportDialog } from './export-dialog';
import { MuteDialog, UNMUTE } from './mute-dialog';
import { Row, Section } from './panel-parts';
import { WallpaperDialog } from './wallpaper-dialog';
import { pinRefusal, useWorkspace, type Entry } from './workspace';

const until = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/** Everything about a conversation that affects only the person looking at it. */
export function ConversationPreferences({ entry }: { entry: Entry }) {
  const { conversation, title, state } = entry;
  const cid = conversation.id;
  const uid = useUid();
  const router = useRouter();
  const mutedUntil = useWorkspace((s) => s.states[cid]?.mutedUntil ?? null);
  const [dialog, setDialog] = useState<'mute' | 'wallpaper' | 'export' | 'clear' | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => setDialog(null);

  const preference = (patch: StatePatch) =>
    setConversationState(uid, cid, patch).catch(() => toastError(null, "Couldn't update this conversation."));

  return (
    <>
      <Section title="This conversation">
        <Row icon={state.pinned ? PinOff : Pin} label={state.pinned ? 'Unpin' : 'Pin to top'} onClick={() => {
          const refusal = state.pinned ? null : pinRefusal();
          if (refusal) toast(refusal);
          else void preference({ pinned: !state.pinned });
        }} />
        {state.muted ? (
          <Row icon={Bell} label="Unmute notifications"
            note={mutedUntil ? `Muted until ${until(mutedUntil)}` : undefined}
            onClick={() => void preference(UNMUTE)} />
        ) : <Row icon={BellOff} label="Mute notifications…" onClick={() => setDialog('mute')} />}
        <Row icon={MailOpen} label="Mark as unread" onClick={() => { void preference({ markedUnread: true }); router.push('/chats'); }} />
        <Row icon={state.archived ? ArchiveRestore : Archive} label={state.archived ? 'Restore from archive' : 'Archive'}
          onClick={() => { void preference({ archived: !state.archived }); toast(state.archived ? 'Restored' : 'Archived'); }} />
        <Row icon={ImageIcon} label="Wallpaper…" onClick={() => setDialog('wallpaper')} />
        {conversation.type !== 'saved' && (
          <div className="border-t border-line text-[14.5px]">
            <Switch label="Private notifications" description="Alerts for this conversation don’t show what was written."
              checked={!!state.hidePreview} onChange={(hidePreview) => void preference({ hidePreview })} />
          </div>
        )}
      </Section>

      <Section title="History">
        <Row icon={Download} label="Export conversation…" onClick={() => setDialog('export')} />
        <Row icon={Eraser} danger label="Clear history for me…" onClick={() => setDialog('clear')} />
      </Section>

      {dialog === 'mute' && <MuteDialog title={title} onPick={(patch) => void preference(patch)} onClose={close} />}
      {dialog === 'wallpaper' && <WallpaperDialog cid={cid} bundled={state.wallpaper ?? null} onBundled={(wallpaper) => void preference({ wallpaper })} onClose={close} />}
      {dialog === 'export' && <ExportDialog cid={cid} title={title} state={state} onClose={close} />}
      <ConfirmDialog open={dialog === 'clear'} title="Clear history for you?" confirmLabel="Clear history" loading={busy} onClose={close}
        body={conversation.type === 'saved'
          ? 'Everything saved so far will disappear from your view on all your devices. It is not erased from the server; to remove a saved item permanently, delete it instead.'
          : 'Messages so far will disappear from your view on all your devices. Nothing is deleted from the server, and everyone else still sees the conversation. This can’t be undone here.'}
        onConfirm={async () => {
          setBusy(true);
          try { await clearHistory(uid, cid, conversation.messageCount); toast('History cleared for you'); close(); }
          catch { toastError(null, "Couldn't clear this history. Check your connection."); }
          finally { setBusy(false); }
        }} />
    </>
  );
}
