import type { Metadata } from 'next';
import { NewConversation } from '@/features/conversations/new-conversation';

export const metadata: Metadata = { title: 'New conversation' };

export default function Page() {
  return <NewConversation />;
}
