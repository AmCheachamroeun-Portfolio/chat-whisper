import type { Metadata } from 'next';
import { AppSettings } from '@/features/pwa/app-settings';

export const metadata: Metadata = { title: 'Install and updates' };

export default function Page() {
  return <AppSettings />;
}
