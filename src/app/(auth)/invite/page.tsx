import type { Metadata } from 'next';
import { InviteScreen } from '@/features/groups/invite-screen';

export const metadata: Metadata = { title: 'Group invite', robots: { index: false, follow: false } };

export default function InvitePage() {
  return <InviteScreen />;
}
