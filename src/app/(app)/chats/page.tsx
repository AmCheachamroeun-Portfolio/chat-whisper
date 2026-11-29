import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { LogoMark } from '@/components/shared/logo';

export const metadata: Metadata = { title: 'Chats' };

export default function Page() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-canvas px-8 text-center">
      <LogoMark size={44} />
      <div>
        <p className="font-semibold">Select a conversation</p>
        <p className="mt-1 text-[14px] text-faint">Or start a new one with someone’s username.</p>
      </div>
      <Link href="/chats/new" className={buttonClass('secondary', 'sm')}>New conversation</Link>
    </div>
  );
}
