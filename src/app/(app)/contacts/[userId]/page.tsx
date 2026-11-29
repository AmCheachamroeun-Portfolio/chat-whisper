import type { Metadata } from 'next';
import { ProfileScreen } from '@/features/contacts/profile-screen';

export const metadata: Metadata = { title: 'Profile' };

export default async function Page({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  return <ProfileScreen key={userId} userId={decodeURIComponent(userId)} />;
}
