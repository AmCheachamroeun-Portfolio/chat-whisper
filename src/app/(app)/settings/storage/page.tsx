import type { Metadata } from 'next';
import { StorageSettings } from '@/features/settings/storage-settings';

export const metadata: Metadata = { title: 'Media and storage' };

export default function Page() {
  return <StorageSettings />;
}
