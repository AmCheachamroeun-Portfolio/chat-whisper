import type { Metadata } from 'next';
import { AppearanceSettings } from '@/features/settings/preference-settings';

export const metadata: Metadata = { title: 'Appearance' };

export default function Page() {
  return <AppearanceSettings />;
}
