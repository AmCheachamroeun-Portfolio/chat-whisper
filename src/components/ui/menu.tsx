'use client';

import type { LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/utils/cn';

export interface MenuItem {
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  onSelect: () => void;
}

export interface Anchor { x: number; y: number }

/** Accessible context menu: arrow keys, Home/End, Escape and focus return. */
export function ContextMenu({ anchor, items, onClose, header, label }: {
  anchor: Anchor;
  items: MenuItem[];
  onClose: () => void;
  header?: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    const pad = 8;
    setPosition({
      left: Math.max(pad, Math.min(anchor.x, window.innerWidth - el.offsetWidth - pad)),
      top: Math.max(pad, Math.min(anchor.y, window.innerHeight - el.offsetHeight - pad)),
    });
  }, [anchor]);

  // Parents pass a new callback on every render; focus handling must run only once per menu.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const returnTo = document.activeElement as HTMLElement | null;
    const dismiss = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) close.current();
    };
    const resized = () => close.current();
    document.addEventListener('pointerdown', dismiss, true);
    window.addEventListener('resize', resized);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      window.removeEventListener('resize', resized);
      returnTo?.focus({ preventScroll: true });
    };
  }, []);

  // Focus the first item once positioned. (Until then it is transparent, not hidden: hidden elements refuse focus.)
  const placed = position !== null;
  useEffect(() => {
    if (placed) ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
  }, [placed]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    const nodes = [...(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      e.preventDefault();
      nodes[(to + nodes.length) % nodes.length]?.focus();
    };
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') move(index + 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') move(index - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(-1);
  };

  return createPortal(
    <div
      ref={ref}
      onKeyDown={onKeyDown}
      className="glass-strong animate-rise fixed z-50 min-w-52 rounded-surface p-1.5"
      style={position ?? { left: anchor.x, top: anchor.y, opacity: 0 }}
    >
      <div role="menu" aria-label={label}>
        {header}
        {items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => { onClose(); item.onSelect(); }}
            className={cn(
              'flex h-10 w-full items-center gap-3 rounded-[9px] px-2.5 text-left text-[14px] hover:bg-accent hover:text-accent-ink focus:bg-accent focus:text-accent-ink focus:outline-none',
              item.danger && 'text-danger hover:bg-danger-soft hover:text-danger focus:bg-danger-soft focus:text-danger',
            )}
          >
            <item.icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
            {item.label}
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
