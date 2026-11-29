'use client';

import { Bell, MessageCircle, Settings, Users, WifiOff, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { LogoMark } from '@/components/shared/logo';
import { useSession, useUid } from '@/features/auth/session';
import { hydrateDrafts, resetDrafts } from '@/features/chat/drafts';
import { flush, startOutbox, stopOutbox } from '@/features/chat/outbox';
import { isCaughtUp, useWorkspaceSync } from '@/features/conversations/workspace';
import { useNotifications, useNotificationSync } from '@/features/notifications/hooks';
import { useAlerts } from '@/features/notifications/watcher';
import { startPresence, useConnected } from '@/features/presence/presence';
import { useViewportHeight } from '@/hooks/use-viewport-height';
import { cn } from '@/utils/cn';

const NAV: Array<{ href: string; label: string; icon: LucideIcon }> = [
  { href: '/chats', label: 'Chats', icon: MessageCircle },
  { href: '/contacts', label: 'Contacts', icon: Users },
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/settings', label: 'Settings', icon: Settings },
];

function useAppServices(uid: string) {
  const ready = useSession((s) => s.preferencesLoaded);
  const showOnline = useSession((s) => s.preferences.showOnline);
  const showLastSeen = useSession((s) => s.preferences.showLastSeen);

  useWorkspaceSync(uid);
  useNotificationSync(uid);
  useViewportHeight();

  useEffect(() => {
    void startOutbox(uid, isCaughtUp);
    void hydrateDrafts();
    const online = () => void flush();
    window.addEventListener('online', online);
    // Queued messages stay on the device; only sign-out deletes them.
    return () => { window.removeEventListener('online', online); void stopOutbox(false); resetDrafts(); };
  }, [uid]);

  useEffect(() => (ready ? startPresence(uid, showOnline, showLastSeen) : undefined), [uid, ready, showOnline, showLastSeen]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const uid = useUid();
  useAppServices(uid);
  const pathname = usePathname();
  const profile = useSession((s) => s.profile);
  const online = useConnected();
  const unreadChats = useAlerts();
  const unreadNotes = useNotifications((s) => s.items.filter((n) => !n.read).length);
  const badges: Record<string, number> = { '/chats': unreadChats, '/notifications': unreadNotes };
  // On phones the tab bar belongs to top-level screens; detail screens are full height.
  const topLevel = NAV.some((n) => n.href === pathname);

  const item = ({ href, label, icon: Icon }: (typeof NAV)[number], mobile: boolean) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    const count = badges[href] ?? 0;
    return (
      <Link key={href} href={href} aria-current={active ? 'page' : undefined} title={mobile ? undefined : label}
        aria-label={count ? `${label}, ${count} unread` : label}
        className={cn(
          'relative flex items-center justify-center transition-colors',
          mobile ? 'h-14 flex-1 flex-col gap-0.5 text-[11px] font-medium' : 'size-11 rounded-[11px] hover:bg-hover',
          active ? (mobile ? 'text-accent-text' : 'bg-accent-soft text-accent-text') : 'text-faint',
        )}>
        <Icon className="size-[22px]" strokeWidth={active ? 2 : 1.7} aria-hidden="true" />
        {mobile && <span aria-hidden="true">{label}</span>}
        {count > 0 && (
          <span aria-hidden="true" className={cn('absolute flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-accent px-1 text-[10.5px] font-semibold text-accent-ink', mobile ? 'top-1.5 left-1/2 ml-1.5' : 'top-0.5 right-0')}>
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    );
  };

  return (
    <div className="fixed inset-x-0 top-0 flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      {!online && (
        <p role="status" className="pt-safe flex shrink-0 items-center justify-center gap-2 border-b border-line bg-raised px-4 py-1.5 text-center text-[13px] text-muted">
          <WifiOff className="size-4 shrink-0" aria-hidden="true" />
          You’re offline. Messages you send will be delivered when you reconnect.
        </p>
      )}
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="hidden w-17 shrink-0 flex-col items-center gap-1.5 border-r border-line bg-canvas py-3.5 md:flex">
          <Link href="/chats" aria-label="ChatWhisper" className="mb-4"><LogoMark size={34} /></Link>
          {NAV.slice(0, 3).map((n) => item(n, false))}
          <span className="flex-1" />
          {item(NAV[3]!, false)}
          <Link href="/settings/profile" aria-label="Your profile" title="Your profile" className="mt-1">
            <Avatar name={profile?.displayName ?? ''} seed={uid} src={profile?.avatarUrl} size={36} />
          </Link>
        </nav>
        <main id="main" className="flex min-w-0 flex-1">{children}</main>
      </div>
      {topLevel && <nav aria-label="Main" className="pb-safe flex shrink-0 border-t border-line bg-surface md:hidden">{NAV.map((n) => item(n, true))}</nav>}
    </div>
  );
}
