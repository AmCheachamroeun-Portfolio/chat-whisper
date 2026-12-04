'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useSession, useUid } from '@/features/auth/session';
import { useEntries, useWorkspace, type Entry } from '@/features/conversations/workspace';
import { displayNameOf, loadProfile } from '@/features/profile/profiles';
import { APP_NAME } from '@/lib/constants';
import { toast } from '@/stores/toast';
import { newAlerts } from './alerts';
import { pushEnabledHere } from './push';

export const notificationPermission = (): NotificationPermission | 'unsupported' =>
  typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;

/** Alerts come from the conversation list that is already being listened to: no extra reads or writes. */
export function useAlerts() {
  const uid = useUid();
  const entries = useEntries();
  const synced = useWorkspace((s) => s.synced);
  const preferences = useSession((s) => s.preferences);
  const pathname = usePathname();
  const router = useRouter();
  const seen = useRef(new Map<string, string>());
  const since = useRef(0);

  useEffect(() => {
    if (!synced) return;
    since.current ||= Date.now() - 5000;
    const viewing = document.visibilityState === 'visible' ? (pathname.match(/^\/chats\/([^/]+)/)?.[1] ?? null) : null;
    const byId = new Map<string, Entry>(entries.map((e) => [e.conversation.id, e]));
    const alerts = newAlerts(
      entries.map((e) => ({
        conversationId: e.conversation.id, lastMessage: e.conversation.lastMessage,
        lastActivityAt: e.conversation.lastActivityAt, muted: e.state.muted,
      })),
      seen.current,
      { uid, since: since.current, viewing },
    );
    for (const alert of alerts) {
      const entry = byId.get(alert.conversationId)!;
      void (async () => {
        const sender = entry.conversation.type === 'group'
          ? displayNameOf(await loadProfile(alert.lastMessage!.senderId))
          : null;
        const body = preferences.messagePreviews && !entry.state.hidePreview ? `${sender ? `${sender}: ` : ''}${alert.lastMessage!.text}` : 'New message';
        const href = `/chats/${alert.conversationId}`;
        if (document.visibilityState === 'visible') {
          if (preferences.inAppAlerts) toast(`${entry.title} — ${body}`, href);
        } else if (preferences.browserNotifications && notificationPermission() === 'granted' && !pushEnabledHere(uid)) {
          // With push on, the service worker shows this one; two would be noise.
          try {
            const note = new Notification(entry.title, { body, tag: alert.conversationId, icon: '/icon.svg' });
            note.onclick = () => { window.focus(); router.push(href); note.close(); };
          } catch { /* some mobile browsers only allow notifications from a service worker */ }
        }
      })();
    }
  }, [entries, synced, uid, pathname, router, preferences]);

  const unread = entries.filter((e) => !e.state.muted && !e.state.archived && (e.unread > 0 || e.state.markedUnread)).length;

  // Keeps the unread count in the tab title across client-side navigations.
  useEffect(() => {
    const apply = () => {
      const base = document.title.replace(/^\(\d+\) /, '') || APP_NAME;
      const next = unread ? `(${unread}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => { observer.disconnect(); document.title = document.title.replace(/^\(\d+\) /, ''); };
  }, [unread]);

  return unread;
}
