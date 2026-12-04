'use client';

import { Switch } from '@/components/ui/field';
import { useUid } from '@/features/auth/session';
import { setAppearanceSync, useAppearanceSync } from './appearance-sync';

export function AppearanceSyncSetting() {
  const uid = useUid();
  const on = useAppearanceSync((s) => s.owner === uid);
  return (
    <div className="rounded-[18px] border border-line bg-surface/85 px-4">
      <Switch label="Use the same look on my devices" checked={on} onChange={(next) => setAppearanceSync(next ? uid : null)}
        description="Copies theme, bundled wallpaper, text size, spacing and effects to devices where this is also on. If a look is already saved to your account, this device takes it on." />
    </div>
  );
}
