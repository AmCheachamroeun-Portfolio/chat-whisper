'use client';

import { openShortcutHelp } from './store';

/** Only where there is likely a physical keyboard. */
export function ShortcutHint() {
  return (
    <button type="button" onClick={openShortcutHelp} className="mt-5 hidden rounded-full px-3 py-1.5 text-[13px] text-muted hover:bg-hover pointer-fine:block">
      Press <kbd className="rounded-[6px] border border-line-strong bg-surface px-1.5 py-0.5 font-sans text-[12px] font-semibold">?</kbd> for keyboard shortcuts
    </button>
  );
}
