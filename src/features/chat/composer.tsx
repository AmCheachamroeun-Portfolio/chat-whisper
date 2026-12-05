'use client';

import { ArrowUp, Check, FileText, Film, Image as ImageIcon, Mic, Pencil, Plus, Reply, RotateCcw, Smile, Square, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { IconButton } from '@/components/ui/button';
import { ContextMenu, type Anchor } from '@/components/ui/menu';
import { Spinner } from '@/components/ui/spinner';
import { compressImage } from '@/features/media/compress';
import { useRecorder } from '@/features/media/use-recorder';
import { VoicePlayer } from '@/features/media/voice-player';
import { FILE_TYPES, IMAGE_MIME_TYPES, LIMITS, VIDEO_MIME_TYPES } from '@/lib/constants';
import { baseMime, validateUpload } from '@/lib/validation/schemas';
import { toastError } from '@/stores/toast';
import type { Message } from '@/types/models';
import { formatBytes, formatDuration } from '@/utils/format';
import { replyRefFor, type ComposerDriver, type UploadItem } from './composer-driver';
import { EmojiPicker } from './emoji-picker';
import { previewText } from './model';

interface Pending extends UploadItem { kind: 'image' | 'video' | 'file'; preview: string | null }
interface Upload { progress: number; error: string | null }

const SEND = 'flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink transition-[transform,background-color,opacity] hover:bg-accent-hover active:scale-92 disabled:opacity-45';

export function Composer({ driver, replyTo, editing, replyName, prefill, onDone, onSent }: {
  driver: ComposerDriver;
  replyTo: Message | null;
  editing: Message | null;
  replyName: string;
  /** Text offered by a suggestion, such as "Say hello". A new `at` applies it again. */
  prefill?: { text: string; at: number } | null;
  onDone: () => void;
  onSent: () => void;
}) {
  const { loadDraft, saveDraft, typing, enterToSend, keptFile } = driver;
  const [draft, setDraft] = useState('');
  const [editText, setEditText] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [upload, setUpload] = useState<Upload | null>(null);
  const [emoji, setEmoji] = useState(false);
  const [menu, setMenu] = useState<Anchor | null>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | null>(null);
  const videoDuration = useRef<number | undefined>(undefined);
  const recorder = useRecorder();
  const closeEmoji = useCallback(() => setEmoji(false), []);

  const text = editing ? editText : draft;
  const busy = upload !== null && upload.error === null;

  useEffect(() => {
    let live = true;
    void loadDraft().then((saved) => { if (live) setDraft((current) => current || saved); });
    return () => { live = false; };
  }, [loadDraft]);

  // Brings back a file that was picked earlier and never sent. Nothing is uploaded until Send.
  const picked = useRef(false);
  useEffect(() => {
    let live = true;
    void keptFile?.load().then((saved) => {
      if (!live || !saved || picked.current) return;
      const visual = saved.kind === 'image' || saved.kind === 'video';
      setPending({ file: saved.file, name: saved.name, kind: saved.kind, preview: visual ? URL.createObjectURL(saved.file) : null });
    });
    return () => { live = false; };
  }, [keptFile]);

  useEffect(() => () => abort.current?.abort(), []);

  // Entering edit mode loads the message text without touching the saved draft.
  const [editingId, setEditingId] = useState<string | null>(null);
  if ((editing?.id ?? null) !== editingId) {
    setEditingId(editing?.id ?? null);
    setEditText(editing?.text ?? '');
  }

  const [prefilled, setPrefilled] = useState(0);
  if (prefill && prefill.at !== prefilled) {
    setPrefilled(prefill.at);
    setDraft(prefill.text);
  }
  useEffect(() => {
    if (!prefill) return;
    saveDraft(prefill.text);
    textarea.current?.focus();
  }, [prefill, saveDraft]);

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
      saveDraft(next);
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
    const isVideo = (VIDEO_MIME_TYPES as readonly string[]).includes(baseMime(file.type));
    const prepared = isImage ? await compressImage(file) : { blob: file, name: file.name };
    const kind = isImage ? 'image' : isVideo ? 'video' : 'file';
    const problem = validateUpload({ kind, name: prepared.name, mime: prepared.blob.type, size: prepared.blob.size });
    if (problem) return toastError(Object.assign(new Error(problem), { name: 'ClientError' }));
    abort.current?.abort();
    setUpload(null);
    videoDuration.current = undefined;
    picked.current = true;
    setPending({ file: prepared.blob, name: prepared.name, kind, preview: isImage || isVideo ? URL.createObjectURL(prepared.blob) : null });
    keptFile?.keep({ file: prepared.blob, name: prepared.name, kind });
    textarea.current?.focus();
  }, [keptFile]);

  const finishSend = () => { typing.stop(); onSent(); onDone(); };

  const uploadAndSend = async (item: UploadItem, caption: string) => {
    const controller = new AbortController();
    abort.current = controller;
    setUpload({ progress: 0, error: null });
    const reply = replyTo ? replyRefFor(replyTo) : null;
    try {
      const attachment = await driver.upload(
        { file: item.file, name: item.name, kind: item.kind, duration: item.duration },
        { signal: controller.signal, onProgress: (progress) => { if (!controller.signal.aborted) setUpload({ progress, error: null }); } },
      );
      await driver.send({ type: item.kind, text: caption, replyTo: reply, attachment });
      setUpload(null);
      return true;
    } catch (error) {
      // A newer upload may already own the progress bar.
      if (abort.current !== controller) return false;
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
      if (value !== editing.text) driver.edit(editing, value).catch(() => toastError(null, "Couldn't save your edit."));
      onDone();
    } else if (pending) {
      if (await uploadAndSend({ ...pending, duration: videoDuration.current }, value)) {
        setPending(null); keptFile?.keep(null); setDraft(''); saveDraft(''); finishSend();
      }
    } else if (value) {
      setDraft(''); saveDraft('');
      finishSend();
      try {
        await driver.send({ type: 'text', text: value, replyTo: replyTo ? replyRefFor(replyTo) : null, attachment: null });
      } catch (error) {
        // Nothing was queued, so the words go back where they were.
        setDraft(value); saveDraft(value);
        toastError(error, "Couldn't queue that message.");
      }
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
    if (await uploadAndSend({ file: blob, name, kind: 'voice', duration }, '')) { recorder.cancel(); finishSend(); }
  };

  const context = editing ?? replyTo;
  const recording = voice.phase === 'recording' || voice.phase === 'preview';
  const percent = Math.round((upload?.progress ?? 0) * 100);

  const progress = upload && !upload.error && (
    <div className="mt-1.5 flex items-center gap-2.5">
      <progress max={1} value={upload.progress} aria-label="Upload progress" className="h-1 min-w-0 flex-1 overflow-hidden rounded-full [&::-moz-progress-bar]:bg-accent [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-accent [&::-webkit-progress-value]:transition-[width]" />
      <span className="text-[12px] text-faint tabular-nums">{percent}%</span>
      <button type="button" className="text-[12.5px] font-semibold text-accent-text" onClick={() => abort.current?.abort()}>Cancel</button>
    </div>
  );
  const failure = upload?.error && (
    <p role="alert" className="mt-1 flex items-center gap-2.5 text-[13px] text-danger">
      <span className="min-w-0 flex-1">{upload.error}</span>
      <button type="button" className="flex items-center gap-1 font-semibold" onClick={() => void (voice.phase === 'preview' ? sendRecording() : submit())}><RotateCcw className="size-3.5" />Retry</button>
    </p>
  );

  return (
    <div className="pb-safe px-2 pt-1 md:px-3">
      <div className="relative mx-auto mb-2 max-w-3xl md:mb-3">
        {emoji && <EmojiPicker onPick={insert} onClose={closeEmoji} />}
        <div className="glass rounded-[24px] p-1.5">
          {context && (
            <div className="animate-rise mb-1.5 flex items-center gap-3 rounded-[18px] bg-surface/75 py-1.5 pr-1.5 pl-3">
              {editing ? <Pencil className="size-4 shrink-0 text-accent-text" aria-hidden="true" /> : <Reply className="size-4 shrink-0 text-accent-text" aria-hidden="true" />}
              <div className="min-w-0 flex-1 border-l-2 border-accent pl-2.5 text-[13px]">
                <p className="font-semibold">{editing ? 'Editing message' : `Replying to ${replyName}`}</p>
                <p className="truncate text-faint">{previewText(context.type, context.text, context.attachment?.name)}</p>
              </div>
              <IconButton label={editing ? 'Cancel editing' : 'Cancel reply'} onClick={onDone} className="!size-8"><X className="size-4" /></IconButton>
            </div>
          )}

          {pending && !editing && (
            <div className="animate-rise mb-1.5 flex items-center gap-3 rounded-[18px] bg-surface/75 p-2">
              {pending.preview && pending.kind === 'video' ? (
                <video src={pending.preview} muted playsInline preload="metadata" aria-label="Selected video preview" className="size-16 shrink-0 rounded-[12px] bg-black object-cover"
                  onLoadedMetadata={(e) => { const seconds = e.currentTarget.duration; videoDuration.current = Number.isFinite(seconds) ? Math.round(seconds) : undefined; }} />
              ) : pending.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- local object URL preview
                <img src={pending.preview} alt="Selected image preview" className="size-16 shrink-0 rounded-[12px] object-cover" />
              ) : <span className="flex size-16 shrink-0 items-center justify-center rounded-[12px] bg-accent-soft text-accent-text"><FileText className="size-6" strokeWidth={1.6} /></span>}
              <div className="min-w-0 flex-1 text-[13px]">
                <p className="truncate font-medium">{pending.name}</p>
                <p className="text-faint">{busy ? 'Uploading' : formatBytes(pending.file.size)}</p>
                {progress}
                {failure}
              </div>
              <IconButton label="Remove attachment" className="!size-8 self-start" onClick={() => { abort.current?.abort(); picked.current = true; setPending(null); keptFile?.keep(null); setUpload(null); }}><X className="size-4" /></IconButton>
            </div>
          )}

          {!pending && upload && <div className="mb-1.5 px-3">{progress}{failure}</div>}

          {recording ? (
            <div className="flex items-center gap-1.5">
              <IconButton label="Delete recording" onClick={() => { abort.current?.abort(); recorder.cancel(); setUpload(null); }}><Trash2 className="size-5" strokeWidth={1.75} /></IconButton>
              {voice.phase === 'recording' ? (
                <>
                  <div role="status" className="flex h-10 flex-1 items-center gap-3 rounded-full bg-danger-soft px-4">
                    <span className="size-2.5 animate-pulse rounded-full bg-danger" aria-hidden="true" />
                    <span className="font-medium">Recording</span>
                    <span className="ml-auto tabular-nums">{formatDuration(voice.seconds)}</span>
                  </div>
                  <IconButton label="Stop recording" onClick={recorder.stop} className="bg-surface text-ink"><Square className="size-4 fill-current" /></IconButton>
                </>
              ) : (
                <>
                  <div className="flex min-w-0 flex-1 justify-center rounded-[18px] bg-surface/75 px-2 py-1"><VoicePlayer seed="preview" duration={voice.recording.duration} resolveSrc={async () => voice.recording.url} /></div>
                  <button type="button" aria-label="Send voice message" disabled={busy} onClick={() => void sendRecording()} className={SEND}>
                    {busy ? <Spinner /> : <ArrowUp className="size-5" strokeWidth={2.25} />}
                  </button>
                </>
              )}
            </div>
          ) : (
            <form onSubmit={(e) => { e.preventDefault(); void submit(); }} className="flex items-end gap-1.5">
              {!editing && (
                <IconButton label="Attach" aria-haspopup="menu" disabled={busy} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ x: r.left, y: r.top - 144 }); }}>
                  <Plus className="size-[22px]" strokeWidth={1.75} />
                </IconButton>
              )}
              <div className="flex min-w-0 flex-1 items-end rounded-[20px] border border-line bg-surface/90 transition-colors focus-within:border-accent">
                <textarea
                  ref={textarea} rows={1} value={text} aria-label="Message" placeholder={pending ? 'Add a caption' : 'Write a message'}
                  onChange={(e) => change(e.target.value)} onKeyDown={onKeyDown}
                  onPaste={(e) => { const file = e.clipboardData.files[0]; if (file && !editing) { e.preventDefault(); void attach(file); } }}
                  className="scroll-area block max-h-40 min-h-[38px] w-full resize-none bg-transparent py-2 pl-3.5 text-[16px] leading-[22px] outline-none placeholder:text-faint md:text-[length:var(--message-size,15px)]"
                />
                <IconButton label="Emoji" data-emoji-toggle active={emoji} aria-expanded={emoji} onClick={() => setEmoji((v) => !v)} className="!size-[38px]"><Smile className="size-5" strokeWidth={1.75} /></IconButton>
              </div>
              {text.trim() || pending || editing || voice.phase === 'starting' ? (
                <button type="submit" aria-label={editing ? 'Save edit' : 'Send message'} disabled={busy || voice.phase === 'starting' || (!!editing && editing.type === 'text' && !text.trim())} className={SEND}>
                  {busy || voice.phase === 'starting' ? <Spinner /> : editing ? <Check className="size-5" strokeWidth={2.25} /> : <ArrowUp className="size-5" strokeWidth={2.25} />}
                </button>
              ) : (
                <IconButton label="Record voice message" onClick={() => void recorder.start()}><Mic className="size-5" strokeWidth={1.75} /></IconButton>
              )}
            </form>
          )}
          {voice.phase === 'idle' && voice.error && <p role="alert" className="px-3 py-1.5 text-[13px] text-danger">{voice.error}</p>}
        </div>
      </div>

      <input ref={photoInput} type="file" hidden accept={IMAGE_MIME_TYPES.join(',')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
      <input ref={videoInput} type="file" hidden accept={VIDEO_MIME_TYPES.join(',')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
      <input ref={fileInput} type="file" hidden accept={Object.keys(FILE_TYPES).map((x) => `.${x}`).join(',')} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void attach(f); }} />
      {menu && (
        <ContextMenu anchor={menu} label="Attach" onClose={() => setMenu(null)} items={[
          { label: 'Photo', icon: ImageIcon, onSelect: () => photoInput.current?.click() },
          { label: 'Video', icon: Film, onSelect: () => videoInput.current?.click() },
          { label: 'File', icon: FileText, onSelect: () => fileInput.current?.click() },
        ]} />
      )}
    </div>
  );
}
