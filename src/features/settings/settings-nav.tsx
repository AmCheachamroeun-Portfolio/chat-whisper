'use client';

import { Ban, Bell, ChevronLeft, ChevronRight, HardDrive, KeyRound, LogOut, MonitorDown, Palette, Shield, UserRound, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/ui/dialog';
import { PageHeader } from '@/components/ui/states';
import { logOut } from '@/features/auth/sign-out';
import { useOutbox } from '@/features/chat/outbox';
import { LegalLinks } from '@/features/marketing/legal-links';
import { cn } from '@/utils/cn';

export const SETTINGS: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/settings/profile', label: 'Profile', icon: UserRound },
  { href: '/settings/account', label: 'Account', icon: KeyRound },
  { href: '/settings/privacy', label: 'Privacy', icon: Shield },
  { href: '/settings/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings/appearance', label: 'Appearance', icon: Palette },
  { href: '/settings/storage', label: 'Media & storage', icon: HardDrive },
  { href: '/settings/app', label: 'Install & updates', icon: MonitorDown },
  { href: '/settings/blocked', label: 'Blocked people', icon: Ban },
];

export function SettingsShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const index = pathname === '/settings';
  const unsent = useOutbox((s) => s.items.length);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-w-0 flex-1 md:gap-2.5">
      <div className={cn('panel flex w-full min-w-0 flex-col md:w-[17rem] md:shrink-0', !index && 'hidden md:flex')}>
        <PageHeader title="Settings" />
        <nav aria-label="Settings sections" className="scroll-area flex-1 p-2">
          <ul>
            {SETTINGS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} aria-current={pathname === href ? 'page' : undefined}
                  className={cn('flex h-12 items-center gap-3 rounded-[13px] px-2.5 transition-colors md:h-11', pathname === href ? 'row-selected font-semibold max-md:bg-hover' : 'hover:bg-hover')}>
                  <span className="flex size-7.5 items-center justify-center rounded-[9px] bg-accent-soft text-accent-text"><Icon className="size-[17px]" strokeWidth={1.75} aria-hidden="true" /></span>
                  <span className="flex-1">{label}</span>
                  <ChevronRight className="size-4 text-faint md:hidden" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => (unsent ? setConfirm(true) : void logOut())}
            className="mt-3 flex h-12 w-full items-center gap-3 rounded-[13px] px-2.5 text-left text-danger hover:bg-danger-soft md:h-11">
            <span className="flex size-7.5 items-center justify-center"><LogOut className="size-[17px]" strokeWidth={1.75} aria-hidden="true" /></span>Sign out
          </button>
          <LegalLinks className="mt-4 px-2.5 pb-2 text-[12.5px] text-faint" />
        </nav>
      </div>
      <div className={cn('panel min-w-0 flex-1 flex-col', index ? 'hidden md:flex' : 'flex')}>
        {children}
      </div>
      <ConfirmDialog open={confirm} title="Sign out with unsent messages?" confirmLabel="Sign out" loading={busy}
        body={`${unsent} unsent ${unsent === 1 ? 'message' : 'messages'}, your drafts and any wallpaper pictures are stored only on this device and will be deleted.`}
        onClose={() => setConfirm(false)} onConfirm={() => { setBusy(true); void logOut(); }} />
    </div>
  );
}

export function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <PageHeader title={title} leading={<Link href="/settings" aria-label="Back to settings" className="-ml-2 flex size-10 items-center justify-center rounded-full text-accent-text hover:bg-hover md:hidden"><ChevronLeft className="size-6" /></Link>} />
      <div className="scroll-area pb-safe flex-1">
        <div className="mx-auto max-w-xl space-y-6 px-4 py-6">{children}</div>
      </div>
    </>
  );
}

export function Group({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h2 className="mb-2 px-4 text-[13px] font-semibold text-muted">{title}</h2>}
      <div className="rounded-[18px] border border-line bg-surface/85 px-4">{children}</div>
    </section>
  );
}
