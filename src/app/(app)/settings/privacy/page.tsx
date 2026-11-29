import type { Metadata } from 'next';
import { PrivacySettings } from '@/features/settings/preference-settings';

export const metadata: Metadata = { title: 'Privacy' };

export default function Page() {
  return <PrivacySettings />;
}
