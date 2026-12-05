'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/field';
import { Spinner } from '@/components/ui/spinner';
import { EmptyState } from '@/components/ui/states';
import { useSession } from '@/features/auth/session';
import { useBlocked, usePersonActions } from '@/features/contacts/hooks';
import { PersonRow } from '@/features/contacts/person-row';
import { PushSetting } from '@/features/notifications/push-setting';
import { notificationPermission } from '@/features/notifications/watcher';
import { displayNameOf, loadProfile, useProfiles } from '@/features/profile/profiles';
import { openShortcutHelp } from '@/features/shortcuts/store';
import { api } from '@/services/api';
import { toastError } from '@/stores/toast';
import { cn } from '@/utils/cn';
import { AppearanceControls } from './appearance-controls';
import { AppearanceSyncSetting } from './appearance-sync-setting';
import { Toggle } from './preference-toggle';
import { savePreference } from './preferences';
import { Group, SettingsPage } from './settings-nav';

function DiscoverableToggle() {
  const profile = useSession((s) => s.profile);
  const [saving, setSaving] = useState(false);
  const on = profile?.discoverable !== false;
  return (
    <Switch label="Appear in search" description="Lets signed-in people find you by username when adding contacts."
      checked={on} disabled={!profile || saving}
      onChange={async (next) => {
        setSaving(true);
        try { await api('/api/profile', { method: 'PATCH', body: { discoverable: next } }); void loadProfile(profile!.uid, true); }
        catch (e) { toastError(e); }
        finally { setSaving(false); }
      }} />
  );
}

function BioVisibilityChoice() {
  const profile = useSession((s) => s.profile);
  const [saving, setSaving] = useState<'everyone' | 'contacts' | null>(null);
  const current = saving ?? (profile?.bioVisibility === 'contacts' ? 'contacts' : 'everyone');
  const choose = async (bioVisibility: 'everyone' | 'contacts') => {
    setSaving(bioVisibility);
    try { await api('/api/profile', { method: 'PATCH', body: { bioVisibility } }); await loadProfile(profile!.uid, true); }
    catch (e) { toastError(e); }
    finally { setSaving(null); }
  };
  return (
    <div className="py-3.5">
      <p id="bio-visibility" className="font-medium">Who can see your About text</p>
      <p className="mt-0.5 text-[13.5px] text-faint">“My contacts” means people you have added. The database itself refuses everyone else.</p>
      <div role="radiogroup" aria-labelledby="bio-visibility" className="mt-2.5 grid grid-cols-2 gap-1 rounded-full bg-hover p-[3px]">
        {(['everyone', 'contacts'] as const).map((value) => (
          <label key={value} className={cn('flex h-9 cursor-pointer items-center justify-center rounded-full text-[14px] font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-text', current === value ? 'bg-surface shadow-bubble' : 'text-muted')}>
            <input type="radio" name="bio-visibility" className="sr-only" checked={current === value} disabled={!profile || !!saving} onChange={() => void choose(value)} />
            {value === 'everyone' ? 'Everyone' : 'My contacts'}
          </label>
        ))}
      </div>
    </div>
  );
}

function WhoCanMessageChoice() {
  const current = useSession((s) => s.preferences.whoCanMessage);
  const ready = useSession((s) => s.preferencesLoaded);
  return (
    <div className="py-3.5">
      <p id="who-can-message" className="font-medium">Who can start a chat with you</p>
      <p className="mt-0.5 text-[13.5px] text-faint">With “My contacts”, only people you have added can open a new chat or add you to a group. Others can send a request first. Chats and groups you’re already in stay as they are, and anyone with an invite link can still share it with you.</p>
      <div role="radiogroup" aria-labelledby="who-can-message" className="mt-2.5 grid grid-cols-2 gap-1 rounded-full bg-hover p-[3px]">
        {(['everyone', 'contacts'] as const).map((value) => (
          <label key={value} className={cn('flex h-9 cursor-pointer items-center justify-center rounded-full text-[14px] font-medium has-focus-visible:outline-2 has-focus-visible:outline-accent-text', current === value ? 'bg-surface shadow-bubble' : 'text-muted')}>
            <input type="radio" name="who-can-message" className="sr-only" checked={current === value} disabled={!ready} onChange={() => savePreference('whoCanMessage', value)} />
            {value === 'everyone' ? 'Everyone' : 'My contacts'}
          </label>
        ))}
      </div>
    </div>
  );
}

export function PrivacySettings() {
  return (
    <SettingsPage title="Privacy">
      <Group title="Activity">
        <div className="divide-y divide-line">
          <Toggle name="showOnline" label="Show when I’m online" description="Only people who share a conversation with you can see this." />
          <Toggle name="showLastSeen" label="Show my last seen time" description="Turning this off also removes the saved time." />
          <Toggle name="showTyping" label="Show when I’m typing" description="You can still see when others are typing." />
        </div>
      </Group>
      <Group title="Conversations">
        <div className="divide-y divide-line">
          <Toggle name="readReceipts" label="Read receipts" description="Share when you’ve read messages, and see when others have read yours. Turning it off removes the read marks you’ve shared, and hides other people’s from you." />
        </div>
      </Group>
      <Group title="Requests">
        <div className="divide-y divide-line">
          <WhoCanMessageChoice />
          <Toggle name="allowRequests" label="Allow contact requests" description="Turn off to stop new requests arriving. Ones already waiting stay until you answer them." />
        </div>
      </Group>
      <Group title="Profile">
        <div className="divide-y divide-line">
          <DiscoverableToggle />
          <BioVisibilityChoice />
        </div>
        <p className="pb-4 text-[14px] text-muted">Signed-in people who know your account, such as anyone you share a conversation with, can still see your name and photo. Your email is never shown.</p>
      </Group>
      <p className="text-[14px]"><Link href="/settings/blocked" className="font-medium text-accent-text">Manage blocked people</Link></p>
      <p className="text-[13px] text-faint">Messages are protected in transit and access is restricted to conversation members. ChatWhisper does not use end-to-end encryption. <Link href="/privacy" className="font-medium text-accent-text">Privacy policy</Link></p>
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
                : 'Shown while ChatWhisper is open in a background tab. For delivery after closing it, use push below.'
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
      <Group title="When ChatWhisper is closed">
        <PushSetting />
      </Group>
      <p className="text-[13px] text-faint">To silence one conversation, mute it from the chat list or its details panel. “Show message text” also applies to push notifications.</p>
    </SettingsPage>
  );
}

export function AppearanceSettings() {
  return (
    <SettingsPage title="Appearance">
      <AppearanceControls />
      <AppearanceSyncSetting />
      <Group title="Typing">
        <Toggle name="enterToSend" label="Press Enter to send" description="Shift+Enter adds a line. When off, use Ctrl or ⌘ with Enter. On touch screens, use the send button." />
      </Group>
      <Group title="Keyboard">
        <div className="flex items-center justify-between gap-4 py-3.5">
          <p className="text-[14px] text-muted">Move around without a mouse.</p>
          <Button variant="secondary" size="sm" onClick={openShortcutHelp}>View shortcuts</Button>
        </div>
      </Group>
    </SettingsPage>
  );
}

export function BlockedSettings() {
  const blocked = useBlocked();
  const profiles = useProfiles(blocked ?? []);
  const actions = usePersonActions();
  return (
    <SettingsPage title="Blocked people">
      <p className="text-[13.5px] text-faint">Someone you block can’t open a chat with you, send you a request, add you to a group or see when you’re online, and your direct chat with them stops accepting messages. In groups you both belong to, you still see each other’s messages, reactions, typing and read marks, though not online status. Leave the group if you don’t want that.</p>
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
