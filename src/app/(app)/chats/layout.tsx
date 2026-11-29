import { ChatsLayout } from '@/features/conversations/chats-layout';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ChatsLayout>{children}</ChatsLayout>;
}
