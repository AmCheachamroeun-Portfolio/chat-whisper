import type { Metadata } from 'next';
import { StorageSettings } from '@/features/settings/preference-settings';

export const metadata: Metadata = { title: 'Media and storage' };

export default function Page() {
  return <StorageSettings />;
}
