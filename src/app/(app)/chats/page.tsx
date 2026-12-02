import type { Metadata } from 'next';
import Link from 'next/link';
import { buttonClass } from '@/components/ui/button';
import { LogoMark } from '@/components/shared/logo';
import { ShortcutHint } from '@/features/shortcuts/shortcut-hint';

export const metadata: Metadata = { title: 'Chats' };

export default function Page() {
  return (
    <div className="panel-chat flex flex-1 flex-col items-center justify-center px-8">
      <div className="glass flex max-w-sm flex-col items-center gap-4 rounded-[28px] px-10 py-9 text-center">
        <LogoMark size={52} />
        <div>
          <p className="text-[17px] font-semibold">Select a conversation</p>
          <p className="mt-1 text-[14px] text-muted">Or start a new one with someone’s username.</p>
        </div>
        <Link href="/chats/new" className={buttonClass('primary', 'sm')}>New conversation</Link>
      </div>
      <ShortcutHint />
    </div>
  );
}
