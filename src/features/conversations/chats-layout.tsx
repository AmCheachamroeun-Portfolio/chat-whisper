'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/utils/cn';
import { ConversationList } from './conversation-list';

/** Two panes from tablet up; one full-screen view at a time on phones. */
export function ChatsLayout({ children }: { children: ReactNode }) {
  const index = usePathname() === '/chats';
  return (
    <>
      <div className={cn('w-full min-w-0 border-line md:w-72 md:shrink-0 md:border-r xl:w-80', !index && 'hidden md:block')}>
        <ConversationList />
      </div>
      <div className={cn('min-w-0 flex-1', index ? 'hidden md:flex' : 'animate-screen flex md:!animate-none')}>{children}</div>
    </>
  );
}
