import type { Metadata } from 'next';
import { BlockedSettings } from '@/features/settings/preference-settings';

export const metadata: Metadata = { title: 'Blocked people' };

export default function Page() {
  return <BlockedSettings />;
}
