'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Dialog } from '@/components/ui/dialog';
import { neighbour, shortcutFor, SHORTCUT_HELP } from './keys';
import { closeShortcutHelp, openShortcutHelp, useShortcutHelp } from './store';

const visible = (selector: string) =>
  [...document.querySelectorAll<HTMLElement>(selector)].find((el) => el.checkVisibility());

/**
 * Keyboard shortcuts for the workspace. They press the same controls a pointer
 * would, found by their data-shortcut mark, so there is one behaviour to maintain.
 */
export function ShortcutLayer({ home = '/chats' }: { home?: string }) {
  const router = useRouter();
  const open = useShortcutHelp((s) => s.open);
  const focusSearch = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const target = e.target as HTMLElement;
      const typing = !!target.closest('input, textarea, select, [contenteditable="true"]');
      const shortcut = shortcutFor(e, typing);
      // A dialog owns the keyboard while it is open.
      if (!shortcut || document.querySelector('dialog[open]')) return;

      if (shortcut === 'help') openShortcutHelp();
      else if (shortcut === 'search') {
        const field = visible('[data-shortcut="search"]');
        if (field) field.focus();
        else { focusSearch.current = true; router.push(home); }
      } else if (shortcut === 'find' || shortcut === 'details') {
        const control = visible(`[data-shortcut="${shortcut}"]`);
        if (!control) return;
        control.click();
      } else {
        const rows = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Conversations"] a')];
        const index = neighbour(rows.length, rows.findIndex((r) => r.getAttribute('aria-current') === 'page'), shortcut === 'next' ? 1 : -1);
        if (index === null) return;
        rows[index]!.click();
        rows[index]!.scrollIntoView({ block: 'nearest' });
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    // Coming from another screen, the search field appears a moment after navigation.
    const watcher = new MutationObserver(() => {
      if (!focusSearch.current) return;
      const field = visible('[data-shortcut="search"]');
      if (field) { focusSearch.current = false; field.focus(); }
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    return () => { window.removeEventListener('keydown', onKey); watcher.disconnect(); };
  }, [router, home]);

  if (!open) return null;
  const mac = /Mac|iPhone|iPad/.test(navigator.userAgent);
  const names: Record<string, string> = { mod: mac ? '⌘' : 'Ctrl', alt: mac ? 'Option' : 'Alt', shift: 'Shift' };

  return (
    <Dialog open onClose={closeShortcutHelp} title="Keyboard shortcuts">
      <dl className="divide-y divide-line">
        {SHORTCUT_HELP.map(({ keys, label }) => (
          <div key={label} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="text-[14px]">{label}</dt>
            <dd className="flex shrink-0 gap-1">
              {keys.map((key) => <kbd key={key} className="flex h-6 min-w-6 items-center justify-center rounded-[7px] border border-line-strong bg-surface px-1.5 font-sans text-[12px] font-medium">{names[key] ?? key}</kbd>)}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
