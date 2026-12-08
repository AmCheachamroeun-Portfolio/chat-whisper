'use client';

import { Bell, MessageCircle, Settings, Users, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { LogoMark } from '@/components/shared/logo';
import { useSession, useUid } from '@/features/auth/session';
import { applyReceiptChoice } from '@/features/auth/receipts';
import { tidyAccount } from '@/features/auth/tidy';
import { hydrateDrafts, receiveDraft, resetDrafts } from '@/features/chat/drafts';
import { resetWallpapers } from '@/features/conversations/chat-wallpaper';
import { flush, startOutbox, stopOutbox } from '@/features/chat/outbox';
import { isCaughtUp, useWorkspaceSync } from '@/features/conversations/workspace';
import { pendingInvite } from '@/features/groups/pending-invite';
import { forgetRestrictedBios } from '@/features/profile/bio';
import { MediaProvider, type MediaSource } from '@/features/media/media-context';
import { forgetMediaUrl, getMediaUrl, getThumbnailUrl } from '@/features/media/media-url';
import { useNotifications, useNotificationSync } from '@/features/notifications/hooks';
import { flushAnnouncements, refreshPush } from '@/features/notifications/push';
import { useAlerts } from '@/features/notifications/watcher';
import { publishTypingChoice, startPresence, useConnected } from '@/features/presence/presence';
import { ReportDialog } from '@/features/reports/report-dialog';
import { RequestDialog } from '@/features/requests/request-dialog';
import { useRequestAlerts } from '@/features/requests/alerts';
import { useRequests, useRequestSync } from '@/features/requests/store';
import { startAppearanceSync, useAppearanceSync } from '@/features/settings/appearance-sync';
import { ShortcutLayer } from '@/features/shortcuts/shortcut-layer';
import { useViewportHeight } from '@/hooks/use-viewport-height';
import { cn } from '@/utils/cn';
import { ConnectionStatus } from './connection-status';
import { SetupStatus } from './setup-status';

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
  const showTyping = useSession((s) => s.preferences.showTyping);
  const shareReads = useSession((s) => s.preferences.readReceipts);

  useWorkspaceSync(uid);
  useNotificationSync(uid);
  useRequestSync(uid);
  useRequestAlerts();
  useViewportHeight();

  useEffect(() => {
    void startOutbox(uid, isCaughtUp, receiveDraft);
    void hydrateDrafts();
    const online = () => { void flush(); flushAnnouncements(); };
    window.addEventListener('online', online);
    flushAnnouncements();
    // Queued messages stay on the device; only sign-out deletes them.
    return () => { window.removeEventListener('online', online); void stopOutbox(false); resetDrafts(); resetWallpapers(); forgetRestrictedBios(); };
  }, [uid]);

  useEffect(() => { void refreshPush(uid).catch(() => {}); }, [uid]);

  useEffect(() => { void tidyAccount(uid); }, [uid]);

  const syncAppearance = useAppearanceSync((s) => s.owner === uid);
  useEffect(() => (syncAppearance ? startAppearanceSync(uid) : undefined), [uid, syncAppearance]);

  useEffect(() => (ready ? startPresence(uid, showOnline, showLastSeen) : undefined), [uid, ready, showOnline, showLastSeen]);

  useEffect(() => { if (ready) publishTypingChoice(uid, showTyping); }, [uid, ready, showTyping]);

  useEffect(() => { if (ready) void applyReceiptChoice(uid, shareReads); }, [uid, ready, shareReads]);
}

export function AppShell({ children }: { children: ReactNode }) {
  const uid = useUid();
  useAppServices(uid);
  const pathname = usePathname();
  const router = useRouter();
  // Someone who signed up from an invite link is brought back to it.
  useEffect(() => { if (pathname === '/chats' && pendingInvite()) router.replace('/invite'); }, [pathname, router]);
  // Tapping a notification while the app is open moves this window there.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const open = (event: MessageEvent<{ type?: string; path?: string } | null>) => {
      const path = event.data?.type === 'OPEN' ? event.data.path : undefined;
      if (path && /^\/chats(\/[A-Za-z0-9_-]{1,128})?$/.test(path)) router.push(path);
    };
    navigator.serviceWorker.addEventListener('message', open);
    navigator.serviceWorker.startMessages();
    return () => navigator.serviceWorker.removeEventListener('message', open);
  }, [router]);
  const profile = useSession((s) => s.profile);
  const online = useConnected();
  const unreadChats = useAlerts();
  const unreadNotes = useNotifications((s) => s.items.filter((n) => !n.read).length);
  const autoLoadImages = useSession((s) => s.preferences.autoLoadImages);
  const media = useMemo<MediaSource>(() => ({ url: getMediaUrl, thumbnail: getThumbnailUrl, forget: forgetMediaUrl, autoLoadImages }), [autoLoadImages]);
  const requests = useRequests((s) => s.incoming.length);
  const badges: Record<string, number> = { '/chats': unreadChats, '/contacts': requests, '/notifications': unreadNotes };
  // On phones the tab bar belongs to top-level screens; detail screens are full height.
  const topLevel = NAV.some((n) => n.href === pathname);

  const item = ({ href, label, icon: Icon }: (typeof NAV)[number], mobile: boolean) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    const count = badges[href] ?? 0;
    return (
      <Link key={href} href={href} aria-current={active ? 'page' : undefined} data-tip={mobile ? undefined : label}
        aria-label={count ? `${label}, ${count} ${href === '/contacts' ? 'requests' : 'unread'}` : label}
        className={cn(
          'flex items-center justify-center transition-[background-color,color,transform] active:scale-95',
          mobile ? 'relative h-13 flex-1 flex-col gap-0.5 rounded-[20px] text-[11px] font-medium' : 'tip size-11 rounded-[15px]',
          active ? (mobile ? 'bg-accent-soft text-accent-text' : 'bg-accent text-accent-ink shadow-bubble') : 'text-muted hover:bg-hover hover:text-ink',
        )}>
        <Icon className="size-[22px]" strokeWidth={active ? 2 : 1.7} aria-hidden="true" />
        {mobile && <span aria-hidden="true">{label}</span>}
        {count > 0 && (
          <span aria-hidden="true" className={cn('absolute flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-surface bg-accent px-1 text-[10px] leading-none font-bold text-accent-ink', mobile ? 'top-0.5 left-1/2 ml-1' : '-top-1 -right-1')}>
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    );
  };

  return (
    <MediaProvider source={media}>
      <div className="fixed inset-x-0 top-0 flex h-[var(--app-height,100dvh)] flex-col overflow-hidden">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2 focus:shadow-float">Skip to content</a>
        <ConnectionStatus online={online} />
        <SetupStatus />
        <div className="flex min-h-0 flex-1 md:gap-2.5 md:p-2.5">
          {/* The rail sits above the panes so its tooltips are never covered. */}
          <nav aria-label="Main" className="glass relative z-30 hidden w-[4.25rem] shrink-0 flex-col items-center gap-2 rounded-panel py-3 md:flex">
            <Link href="/chats" aria-label="ChatWhisper" className="mb-3"><LogoMark size={36} /></Link>
            {NAV.slice(0, 3).map((n) => item(n, false))}
            <span className="flex-1" />
            {item(NAV[3]!, false)}
            <Link href="/settings/profile" data-tip="Your profile" className="tip mt-1 rounded-[34%]">
              <Avatar name={profile?.displayName ?? ''} seed={uid} src={profile?.avatarUrl} size={40} />
              <span className="sr-only">Your profile</span>
            </Link>
          </nav>
          <main id="main" className="flex min-w-0 flex-1 md:gap-2.5">{children}</main>
        </div>
        {topLevel && (
          <div className="panel pb-safe shrink-0 px-3 pt-1.5 md:hidden">
            <nav aria-label="Main" className="glass mb-2 flex gap-1 rounded-[26px] p-1">{NAV.map((n) => item(n, true))}</nav>
          </div>
        )}
      </div>
      <ShortcutLayer />
      <RequestDialog />
      <ReportDialog />
    </MediaProvider>
  );
}
