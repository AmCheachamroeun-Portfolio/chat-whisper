'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { LIMITS } from '@/lib/constants';

/*
 * AAC in MP4 comes first because every current browser, Safari included, plays it.
 * It is named with its codec: a bare "audio/mp4" can give Opus inside MP4 in some
 * browsers, so that stays a fallback for those that record nothing else.
 */
const FORMATS = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];

export interface Recording { blob: Blob; url: string; duration: number; name: string }

export type RecorderState =
  | { phase: 'idle'; error: string | null }
  | { phase: 'starting' }
  | { phase: 'recording'; seconds: number }
  | { phase: 'preview'; recording: Recording };

export function useRecorder() {
  const [state, setState] = useState<RecorderState>({ phase: 'idle', error: null });
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const discard = useRef(false);
  const previewUrl = useRef<string | null>(null);

  const release = useCallback(() => {
    clearInterval(timer.current);
    recorder.current?.stream.getTracks().forEach((t) => t.stop());
    recorder.current = null;
  }, []);

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  const cancel = useCallback(() => {
    discard.current = true;
    stop();
    release();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = null;
    setState({ phase: 'idle', error: null });
  }, [release, stop]);

  const start = useCallback(async () => {
    const mimeType = typeof MediaRecorder !== 'undefined' && FORMATS.find((f) => MediaRecorder.isTypeSupported(f));
    if (!mimeType || !navigator.mediaDevices?.getUserMedia) {
      setState({ phase: 'idle', error: "This browser can't record voice messages." });
      return;
    }
    setState({ phase: 'starting' });
    discard.current = false;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      setState({ phase: 'idle', error: denied ? 'Microphone access is blocked. Allow it in your browser settings.' : 'No microphone is available.' });
      return;
    }
    if (discard.current) { stream.getTracks().forEach((t) => t.stop()); return; }
    const media = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32_000 });
    const chunks: Blob[] = [];
    const startedAt = Date.now();
    media.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    media.onstop = () => {
      const duration = (Date.now() - startedAt) / 1000;
      release();
      if (discard.current) return;
      const type = mimeType.split(';')[0]!;
      const blob = new Blob(chunks, { type });
      const url = URL.createObjectURL(blob);
      previewUrl.current = url;
      setState({
        phase: 'preview',
        recording: { blob, url, duration: Math.min(duration, LIMITS.voiceSeconds), name: `voice-message.${type.split('/')[1]}` },
      });
    };
    recorder.current = media;
    media.start(1000);
    setState({ phase: 'recording', seconds: 0 });
    timer.current = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      if (seconds >= LIMITS.voiceSeconds) stop();
      else setState({ phase: 'recording', seconds });
    }, 250);
  }, [release, stop]);

  useEffect(() => () => {
    discard.current = true;
    stop();
    release();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, [release, stop]);

  return { state, start, stop, cancel };
}
