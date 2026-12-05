'use client';

import { Switch } from '@/components/ui/field';
import { useSession } from '@/features/auth/session';
import type { Preferences } from '@/types/models';
import { savePreference } from './preferences';

/** The preferences that are simply on or off. */
type Flag = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];

/** A switch bound to one of the account's saved preferences. */
export function Toggle({ name, label, description }: { name: Flag; label: string; description?: string }) {
  const value = useSession((s) => s.preferences[name]);
  const ready = useSession((s) => s.preferencesLoaded);
  return <Switch label={label} description={description} checked={value} disabled={!ready} onChange={(v) => savePreference(name, v)} />;
}
