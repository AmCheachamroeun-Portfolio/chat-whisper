'use client';

import { Switch } from '@/components/ui/field';
import { useSession } from '@/features/auth/session';
import type { Preferences } from '@/types/models';
import { savePreference } from './preferences';

/** A switch bound to one of the account's saved preferences. */
export function Toggle({ name, label, description }: { name: keyof Preferences; label: string; description?: string }) {
  const value = useSession((s) => s.preferences[name]);
  const ready = useSession((s) => s.preferencesLoaded);
  return <Switch label={label} description={description} checked={value} disabled={!ready} onChange={(v) => savePreference(name, v)} />;
}
