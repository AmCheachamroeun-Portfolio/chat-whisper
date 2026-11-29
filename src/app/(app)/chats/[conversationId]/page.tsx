import type { Metadata } from 'next';
import { ChatView } from '@/features/chat/chat-view';

export const metadata: Metadata = { title: 'Conversation' };

export default async function Page({ params }: { params: Promise<{ conversationId: string }> }) {
  const { conversationId } = await params;
  return <ChatView cid={decodeURIComponent(conversationId)} />;
}
