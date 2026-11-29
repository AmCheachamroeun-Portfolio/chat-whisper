'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/states';
import { useSession } from '@/features/auth/session';
import { purgeAndReload } from '@/features/auth/sign-out';
import { localStore, stopOutbox, useOutbox } from '@/features/chat/outbox';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { notificationPermission } from '@/features/notifications/watcher';
import { displayNameOf, useProfiles } from '@/features/profile/profiles';
import { useTheme } from '@/hooks/use-theme';
import type { Theme } from '@/lib/theme';
import type { Preferences } from '@/types/models';
import { cn } from '@/utils/cn';
import { formatBytes } from '@/utils/format';
import { savePreference } from './preferences';
import { Group, SettingsPage } from './settings-nav';

function Toggle({ name, label, description }: { name: keyof Preferences; label: string; description?: string }) {
  const value = useSession((s) => s.preferences[name]);
  const ready = useSession((s) => s.preferencesLoaded);
  return <Switch label={label} description={description} checked={value} disabled={!ready} onChange={(v) => savePreference(name, v)} />;
}

export function PrivacySettings() {
  return (
    <SettingsPage title="Privacy">
      <Group title="Activity">
        <div className="divide-y divide-line">
          <Toggle name="showOnline" label="Show when I’m online" description="Only people who share a conversation with you can see this." />
          <Toggle name="showLastSeen" label="Show my last seen time" description="Turning this off also removes the saved time." />
        </div>
      </Group>
      <Group title="What others can see">
        <p className="py-4 text-[14px] text-muted">Signed-in people can find your username, display name, photo and about text. Your email is never shown. Read receipts are shared inside conversations.</p>
      </Group>
      <p className="text-[14px]"><Link href="/settings/blocked" className="font-medium text-accent-text">Manage blocked people</Link></p>
      <p className="text-[13px] text-faint">Messages are protected in transit and access is restricted to conversation members. ChatWhisper does not use end-to-end encryption.</p>
    </SettingsPage>
  );
}

export function NotificationSettings() {
  const enabled = useSession((s) => s.preferences.browserNotifications);
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');
  // eslint-disable-next-line react-hooks/set-state-in-effect -- browser permission is only readable after mount
  useEffect(() => setPermission(notificationPermission()), []);

  return (
    <SettingsPage title="Notifications">
      <Group>
        <div className="divide-y divide-line">
          <Toggle name="inAppAlerts" label="In-app alerts" description="A short banner when a message arrives in another conversation." />
          <Switch label="Browser notifications" checked={enabled && permission === 'granted'}
            disabled={permission === 'unsupported' || permission === 'denied'}
            description={
              permission === 'unsupported' ? 'This browser doesn’t support notifications.'
                : permission === 'denied' ? 'Blocked by your browser. Allow notifications for this site in browser settings.'
                : 'Shown while ChatWhisper is open in a background tab. Nothing is delivered after you close it.'
            }
            onChange={async (on) => {
              if (on && notificationPermission() !== 'granted') {
                const result = await Notification.requestPermission();
                setPermission(result);
                if (result !== 'granted') return;
              }
              savePreference('browserNotifications', on);
            }} />
          <Toggle name="messagePreviews" label="Show message text" description="Include the message in alerts and notifications." />
        </div>
      </Group>
      <p className="text-[13px] text-faint">To silence one conversation, mute it from the chat list or its details panel.</p>
    </SettingsPage>
  );
}

export function AppearanceSettings() {
  const [theme, setTheme] = useTheme();
  const options: Array<[Theme, string]> = [['light', 'Light'], ['dark', 'Dark'], ['system', 'System']];
  return (
    <SettingsPage title="Appearance">
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold text-muted">Theme</legend>
        <div className="grid grid-cols-3 gap-3">
          {options.map(([value, label]) => (
            <label key={value} className={cn('cursor-pointer rounded-surface border bg-surface p-2 text-center has-focus-visible:outline-2 has-focus-visible:outline-accent', theme === value ? 'border-accent ring-1 ring-accent' : 'border-line')}>
              <input type="radio" name="theme" value={value} checked={theme === value} onChange={() => setTheme(value)} className="sr-only" />
              <span aria-hidden="true" className="flex h-14 overflow-hidden rounded-[8px] border border-line">
                {(value === 'system' ? ['light', 'dark'] : [value]).map((tone) => (
                  <span key={tone} className="flex flex-1 flex-col justify-end gap-1 p-1.5" style={{ background: tone === 'light' ? '#f4f2ee' : '#121110' }}>
                    <span className="h-2 w-3/5 rounded" style={{ background: tone === 'light' ? '#fdfcfa' : '#22201e' }} />
                    <span className="h-2 w-1/2 self-end rounded" style={{ background: tone === 'light' ? '#e9cfc0' : '#4d3224' }} />
                  </span>
                ))}
              </span>
              <span className="mt-2 block text-[13.5px] font-medium">{label}</span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-[13px] text-faint">The theme is saved on this device.</p>
      </fieldset>
      <Group title="Typing">
        <Toggle name="enterToSend" label="Press Enter to send" description="Shift+Enter adds a line. When off, use Ctrl or ⌘ with Enter. On touch screens, use the send button." />
      </Group>
    </SettingsPage>
  );
}

export function StorageSettings() {
  const unsent = useOutbox((s) => s.items.length);
  const [usage, setUsage] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [persistent, setPersistent] = useState(true);
  useEffect(() => {
    void navigator.storage?.estimate().then((e) => setUsage(e.usage ?? null));
    void localStore().then((store) => setPersistent(store.persistent));
  }, []);

  return (
    <SettingsPage title="Media & storage">
      <Group title="Media">
        <Toggle name="autoLoadImages" label="Load photos automatically" description="Turn off to save data. Tap a photo to load it." />
      </Group>
      <Group title="This device">
        <div className="py-4">
          <p className="text-[14px] text-muted">
            Recent conversations, drafts and unsent messages are kept on this device so ChatWhisper opens quickly and works briefly offline.
            {usage !== null && <> This site is using about {formatBytes(usage)}.</>}
          </p>
          {!persistent && <p role="status" className="mt-2 text-[13.5px] text-danger">Local storage is unavailable, so drafts and unsent messages last only until you close this tab.</p>}
          <Button variant="secondary" size="sm" className="mt-4" onClick={() => setConfirm(true)}>Clear cached data</Button>
        </div>
      </Group>
      <ConfirmDialog open={confirm} title="Clear cached data?" confirmLabel="Clear" loading={busy} onClose={() => setConfirm(false)}
        body={<>Cached messages and drafts on this device will be removed and the app will reload. Messages on the server are not affected.{unsent > 0 && <strong className="mt-2 block text-danger">{unsent} unsent {unsent === 1 ? 'message' : 'messages'} will be lost.</strong>}</>}
        onConfirm={async () => { setBusy(true); await stopOutbox(true); await purgeAndReload('/chats'); }} />
    </SettingsPage>
  );
}

export function BlockedSettings() {
  const blocked = useBlocked();
  const profiles = useProfiles(blocked ?? []);
  const actions = usePersonActions();
  return (
    <SettingsPage title="Blocked people">
      {blocked === null ? <div className="flex justify-center py-8"><Spinner label="Loading" /></div> : blocked.length === 0 ? (
        <EmptyState title="No one is blocked">Block someone from their profile or a conversation’s details.</EmptyState>
      ) : (
        <Group>
          <ul className="divide-y divide-line">
            {blocked.map((id) => {
              const profile = profiles[id];
              const unblock = <Button variant="secondary" size="sm" onClick={() => void actions.setBlocked(id, false)}>Unblock</Button>;
              return (
                <li key={id}>
                  {profile ? <PersonRow profile={profile} trailing={unblock} /> : <div className="flex min-h-15 items-center justify-between gap-3"><span className="text-faint">{displayNameOf(profile)}</span>{unblock}</div>}
                </li>
              );
            })}
          </ul>
        </Group>
      )}
    </SettingsPage>
  );
}
