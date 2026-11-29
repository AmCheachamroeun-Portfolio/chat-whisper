'use client';

import { ArrowUp, Check, FileText, Image as ImageIcon, Mic, Paperclip, Pencil, Reply, RotateCcw, Smile, Square, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { ContextMenu, type Anchor } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { useSession } from '@/features/auth/session';
import { compressImage, uploadMedia } from '@/features/media/upload';
import { useRecorder } from '@/features/media/use-recorder';
import { VoicePlayer } from '@/features/media/voice-player';
import { useTypingSignal } from '@/features/presence/typing';
import { FILE_TYPES, IMAGE_MIME_TYPES, LIMITS } from '@/lib/constants';
import { validateUpload } from '@/lib/validation/schemas';
import { toastError } from '@/stores/toast';
import type { Conversation, Message, ReplyRef } from '@/types/models';
import { formatBytes, formatDuration } from '@/utils/format';
import { loadDraft, saveDraft } from './drafts';
import { EmojiPicker } from './emoji-picker';
import { previewText } from './model';
import { enqueue } from './outbox';
import { editMessage, newMessageId } from './repository';

interface Pending { file: Blob; name: string; kind: 'image' | 'file'; preview: string | null }
interface Upload { progress: number; error: string | null }

export const replyRefFor = (m: Message): ReplyRef => ({
  id: m.id, senderId: m.senderId, type: m.type === 'system' ? 'text' : m.type,
  preview: previewText(m.type, m.text, m.attachment?.name),
});

export function Composer({ conversation, replyTo, editing, replyName, onDone, onSent }: {
  conversation: Conversation;
  replyTo: Message | null;
  editing: Message | null;
  replyName: string;
  onDone: () => void;
  onSent: () => void;
}) {
  const uid = useSession((s) => s.uid!);
  const enterToSend = useSession((s) => s.preferences.enterToSend);
  const cid = conversation.id;
  const [draft, setDraft] = useState('');
  const [editText, setEditText] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [emoji, setEmoji] = useState(false);
  const [menu, setMenu] = useState<Anchor | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const typing = useTypingSignal(cid, uid, !conversation.locked);
  const recorder = useRecorder();

  const text = editing ? editText : draft;
  const busy = upload !== null && upload.error === null;

  useEffect(() => {
    let live = true;
    void loadDraft(cid).then((saved) => { if (live) setDraft((current) => current || saved); });
    return () => { live = false; abort.current?.abort(); };
  }, [cid]);

  // Entering edit mode loads the message text without touching the saved draft.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setEditText(editing?.text ?? '');
  }

  useEffect(() => { if (editing || replyTo) textarea.current?.focus(); }, [editing, replyTo]);

  useLayoutEffect(() => {
    const el = textarea.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [text, recorder.state.phase]);

  useEffect(() => () => { if (pending?.preview) URL.revokeObjectURL(pending.preview); }, [pending]);

  const change = (value: string) => {
    const next = value.slice(0, LIMITS.messageLength);
    if (editing) setEditText(next);
    else {
      setDraft(next);
      saveDraft(cid, next);
      if (next.trim()) typing.signal(); else typing.stop();
    }
  };

  const insert = (value: string) => {
    const el = textarea.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    change(text.slice(0, start) + value + text.slice(end));
    requestAnimationFrame(() => el?.setSelectionRange(start + value.length, start + value.length));
  };

  const attach = useCallback(async (file: File) => {
    const isImage = (IMAGE_MIME_TYPES as readonly string[]).includes(file.type);
    const prepared = isImage ? await compressImage(file) : { blob: file, name: file.name };
    const kind = isImage ? 'image' : 'file';
    const problem = validateUpload({ kind, name: prepared.name, mime: prepared.blob.type, size: prepared.blob.size });
    if (problem) return toastError(Object.assign(new Error(problem), { name: 'ClientError' }));
    setUpload(null);
    setPending({ file: prepared.blob, name: prepared.name, kind, preview: isImage ? URL.createObjectURL(prepared.blob) : null });
    textarea.current?.focus();
  }, []);

  const finishSend = () => { typing.stop(); onSent(); onDone(); };

  const uploadAndQueue = async (item: { file: Blob; name: string; kind: 'image' | 'file' | 'voice'; duration?: number }, caption: string) => {
    abort.current = new AbortController();
    setUpload({ progress: 0, error: null });
    const reply = replyTo ? replyRefFor(replyTo) : null;
    try {
      const attachment = await uploadMedia({
        ...item, purpose: 'attachment', conversationId: cid, signal: abort.current.signal,
        onProgress: (progress) => setUpload({ progress, error: null }),
      });
      await enqueue({ id: newMessageId(cid), conversationId: cid, type: item.kind, text: caption, replyTo: reply, attachment });
      setUpload(null);
      return true;
    } catch (error) {
      if ((error as Error).name === 'AbortError') setUpload(null);
      else setUpload({ progress: 0, error: (error as Error).name === 'ClientError' ? (error as Error).message : 'Upload failed.' });
      return false;
    }
  };

  const submit = async () => {
    const value = text.trim();
    if (busy) return;
    if (editing) {
      if (!value && editing.type === 'text') return;
      if (value !== editing.text) editMessage(conversation, editing, value).catch(() => toastError(null, "Couldn't save your edit."));
      onDone();
    } else if (pending) {
      if (await uploadAndQueue(pending, value)) {
        setPending(null); setDraft(''); saveDraft(cid, ''); finishSend();
      }
    } else if (value) {
      setDraft(''); saveDraft(cid, '');
      finishSend();
      await enqueue({ id: newMessageId(cid), conversationId: cid, type: 'text', text: value, replyTo: replyTo ? replyRefFor(replyTo) : null, attachment: null });
    }
    textarea.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (editing || replyTo) { e.preventDefault(); onDone(); }
      return;
    }
    // On touch keyboards Return adds a line; composing text (IME) is never interrupted.
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    const send = e.metaKey || e.ctrlKey || (enterToSend && !e.shiftKey && !touch);
    if (send) { e.preventDefault(); void submit(); }
  };

  const voice = recorder.state;
  const sendRecording = async () => {
    if (voice.phase !== 'preview') return;
    const { blob, name, duration } = voice.recording;
    if (await uploadAndQueue({ file: blob, name, kind: 'voice', duration }, '')) { recorder.cancel(); finishSend(); }
  };

  const context = editing ?? replyTo;

  return (
    <div className="pb-safe shrink-0 border-t border-line bg-surface">
      <div className="relative mx-auto max-w-3xl px-2.5 py-2.5 md:px-4">
        {context && (
          <div className="mb-2 flex items-center gap-3 rounded-control border-l-[3px] border-accent bg-raised py-1.5 pr-1 pl-3">
            {editing ? <Pencil className="size-4 shrink-0 text-accent-text" aria-hidden="true" /> : <Reply className="size-4 shrink-0 text-accent-text" aria-hidden="true" />}
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-semibold">{editing ? 'Editing message' : `Replying to ${replyName}`}</p>
              <p className="truncate text-faint">{previewText(context.type, context.text, context.attachment?.name)}</p>
            </div>
            <IconButton label={editing ? 'Cancel editing' : 'Cancel reply'} onClick={onDone}><X className="size-4" /></IconButton>
          </div>
        )}

        {pending && !editing && (
          <div className="mb-2 flex items-center gap-3 rounded-control border border-line bg-canvas p-2">
            {pending.preview ? (
              // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
              <img src={pending.preview} alt="Selected image preview" className="size-14 rounded-[6px] object-cover" />
            ) : <span className="flex size-14 items-center justify-center rounded-[6px] bg-raised"><FileText className="size-5 text-muted" /></span>}
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="truncate font-medium">{pending.name}</p>
              <p className="text-faint">{formatBytes(pending.file.size)}</p>
            </div>
            <IconButton label={busy ? 'Cancel upload' : 'Remove attachment'} onClick={() => { abort.current?.abort(); setPending(null); setUpload(null); }}><X className="size-4" /></IconButton>
          </div>
        )}

        {upload && (
          <div className="mb-2 text-[13px]">
            {upload.error ? (
              <p role="alert" className="flex items-center gap-2 text-danger">
                <span className="flex-1">{upload.error}</span>
                <button type="button" className="flex items-center gap-1 font-semibold" onClick={() => void (voice.phase === 'preview' ? sendRecording() : submit())}><RotateCcw className="size-3.5" />Retry</button>
              </p>
            ) : (
              <div className="flex items-center gap-3">
                <progress max={1} value={upload.progress} aria-label="Upload progress" className="h-1 flex-1 overflow-hidden rounded-full [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-raised [&::-webkit-progress-value]:bg-accent" />
                <span className="text-faint tabular-nums">{Math.round(upload.progress * 100)}%</span>
                <button type="button" className="font-medium text-muted" onClick={() => abort.current?.abort()}>Cancel</button>
              </div>
            )}
          </div>
        )}

        {voice.phase === 'recording' || voice.phase === 'preview' ? (
          <div className="flex items-center gap-2">
            <IconButton label="Delete recording" onClick={() => { abort.current?.abort(); recorder.cancel(); setUpload(null); }}><Trash2 className="size-5" /></IconButton>
            {voice.phase === 'recording' ? (
              <>
                <div role="status" className="flex h-11 flex-1 items-center gap-3 rounded-control bg-danger-soft px-3">
                  <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
                  <span className="font-medium">Recording</span>
                  <span className="ml-auto tabular-nums">{formatDuration(voice.seconds)}</span>
                </div>
                <IconButton label="Stop recording" onClick={recorder.stop} className="bg-raised text-ink"><Square className="size-4 fill-current" /></IconButton>
              </>
            ) : (
              <>
                <div className="flex min-w-0 flex-1 justify-center"><VoicePlayer seed="preview" duration={voice.recording.duration} resolveSrc={async () => voice.recording.url} /></div>
                <button type="button" aria-label="Send voice message" disabled={busy} onClick={() => void sendRecording()} className="flex size-10 items-center justify-center rounded-control bg-accent text-accent-ink disabled:opacity-50">
                  {busy ? <Spinner /> : <ArrowUp className="size-5" />}
                </button>
              </>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex items-end gap-1.5">
            {!editing && (
              <IconButton label="Attach" disabled={busy} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.top - 100 }); }}>
                <Paperclip className="size-5" strokeWidth={1.75} />
              </IconButton>
            )}
            <div className="flex min-w-0 flex-1 items-end rounded-[11px] border border-line-strong bg-canvas focus-within:border-accent">
              <textarea
                ref={textarea} rows={1} value={text} aria-label="Message" placeholder={pending ? 'Add a caption' : 'Write a message'}
                onChange={(e) => change(e.target.value)} onKeyDown={onKeyDown}
                onPaste={(e) => { const file = e.clipboardData.files[0]; if (file && !editing) { e.preventDefault(); void attach(file); } }}
                className="scroll-area block max-h-40 min-h-10 w-full resize-none bg-transparent py-[9px] pl-3 text-[16px] leading-[22px] outline-none placeholder:text-faint md:text-[15px]"
              />
              <IconButton label="Emoji" data-emoji-toggle active={emoji} onClick={() => setEmoji((v) => !v)} className="!size-10"><Smile className="size-5" strokeWidth={1.75} /></IconButton>
            </div>
            {text.trim() || pending || editing || voice.phase === 'starting' ? (
              <button type="submit" aria-label={editing ? 'Save edit' : 'Send message'} disabled={busy || voice.phase === 'starting' || (!!editing && editing.type === 'text' && !text.trim())}
                className="flex size-10.5 shrink-0 items-center justify-center rounded-[11px] bg-accent text-accent-ink transition-transform active:scale-95 disabled:opacity-50">
                {busy || voice.phase === 'starting' ? <Spinner /> : editing ? <Check className="size-5" /> : <ArrowUp className="size-5" strokeWidth={2.25} />}
              </button>
            ) : (
              <IconButton label="Record voice message" onClick={() => void recorder.start()} className="!size-10.5"><Mic className="size-5" strokeWidth={1.75} /></IconButton>
            )}
          </form>
        )}
        {voice.phase === 'idle' && voice.error && <p role="alert" className="mt-1.5 text-[13px] text-danger">{voice.error}</p>}
        {emoji && <EmojiPicker onPick={insert} onClose={() => setEmoji(false)} />}
      </div>

      <input ref={photoInput} type="file" hidden accept={IMAGE_MIME_TYPES.join(',')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
      <input ref={fileInput} type="file" hidden accept={Object.keys(FILE_TYPES).map((x) => `.${x}`).join(',')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
      {menu && (
        <ContextMenu anchor={menu} label="Attach" onClose={() => setMenu(null)} items={[
          { label: 'Photo', icon: ImageIcon, onSelect: () => photoInput.current?.click() },
          { label: 'File', icon: FileText, onSelect: () => fileInput.current?.click() },
        ]} />
      )}
    </div>
  );
}
