import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  appendMessage, changeMessage, createDemo, DEMO_FILES, DEMO_PROFILES, DEMO_UID, deleted, demoMessage, reacted,
} from '@/features/demo/model';

const root = fileURLToPath(new URL('../..', import.meta.url));
const src = join(root, 'src');

/** Every module a file pulls in at run time, including dynamic imports. */
function runtimeImports(source: string) {
  const withoutTypes = source.replace(/^(import|export)\s+type\s[\s\S]*?from\s+'[^']+';?$/gm, '');
  return [...withoutTypes.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|^import\s+)'([^']+)'/gm)].map((m) => m[1]!);
}

function resolveLocal(from: string, specifier: string) {
  const base = specifier.startsWith('@/') ? join(src, specifier.slice(2)) : resolve(dirname(from), specifier);
  const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((end) => base + end).find((p) => existsSync(p) && statSync(p).isFile());
  if (!found) throw new Error(`Cannot resolve ${specifier} from ${relative(root, from)}`);
  return found;
}

function graph(entry: string) {
  const files = new Set<string>();
  const external = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    for (const specifier of runtimeImports(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('@/') || specifier.startsWith('.')) queue.push(resolveLocal(file, specifier));
      else external.add(specifier);
    }
  }
  return { files: [...files].map((f) => relative(src, f)), external: [...external] };
}

describe('the guest demo is cut off from every backend', () => {
  const demo = graph(join(src, 'app/demo/page.tsx'));

  it('follows the real component tree', () => {
    expect(demo.files).toEqual(expect.arrayContaining([
      'features/demo/demo-app.tsx', 'features/chat/message-list.tsx', 'features/chat/composer.tsx',
    ]));
  });

  it('never imports Firebase, the API client or server code', () => {
    expect(demo.external.filter((s) => /^(firebase|firebase-admin|cloudinary|dexie)(\/|$)/.test(s))).toEqual([]);
    expect(demo.files.filter((f) => /^(services\/|lib\/firebase\/|lib\/indexeddb\/|server\/|features\/auth\/)/.test(f))).toEqual([]);
  });

  it('makes no network requests of its own', () => {
    const own = demo.files.filter((f) => f.startsWith('features/demo/'));
    for (const file of own) {
      expect(readFileSync(join(src, file), 'utf8'), file).not.toMatch(/\bfetch\(|XMLHttpRequest|WebSocket|sendBeacon|localStorage/);
    }
  });

  it('would notice a Firebase import in the signed-in app', () => {
    expect(graph(join(src, 'features/chat/chat-view.tsx')).external.some((s) => s.startsWith('firebase/'))).toBe(true);
  });
});

describe('demo data', () => {
  const now = Date.UTC(2026, 0, 15, 12);

  it('is self-consistent', () => {
    for (const chat of createDemo(now)) {
      expect(chat.conversation.messageCount).toBe(chat.messages.length);
      expect(chat.conversation.lastMessage).not.toBeNull();
      const times = chat.messages.map((m) => m.createdAt);
      expect(times).toEqual([...times].sort((a, b) => a - b));
      for (const m of chat.messages) {
        expect(DEMO_PROFILES[m.senderId]).toBeDefined();
        if (m.attachment) expect(existsSync(join(root, 'public', DEMO_FILES[m.attachment.mediaId]!))).toBe(true);
      }
    }
  });

  it('keeps the list summary in step with edits and deletions', () => {
    let chats = appendMessage(createDemo(now), 'mina', demoMessage('x', DEMO_UID, 'On my way', now));
    const row = () => chats.find((c) => c.conversation.id === 'mina')!.conversation.lastMessage!.text;
    expect(row()).toBe('On my way');
    chats = changeMessage(chats, 'mina', 'x', (m) => deleted(m, now));
    expect(row()).toBe('Message deleted');
  });

  it('keeps one reaction per person', () => {
    const base = demoMessage('x', 'mina', 'Hi', now, { reactions: { dara: '👍' } });
    const twice = reacted(reacted(base, DEMO_UID, '👍'), DEMO_UID, '❤️');
    expect(twice.reactions).toEqual({ dara: '👍', you: '❤️' });
    expect(reacted(twice, DEMO_UID, null).reactions).toEqual({ dara: '👍' });
  });
});
