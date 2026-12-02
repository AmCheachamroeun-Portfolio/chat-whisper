import Link from 'next/link';
import { LogoMark } from '@/components/shared/logo';
import { buttonClass } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="glass-strong flex w-full max-w-md flex-col items-center gap-4 rounded-[30px] px-8 py-10 text-center">
      <LogoMark size={48} />
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted">The address may be mistyped, or the page no longer exists.</p>
      <Link href="/" className={buttonClass('primary', 'sm')}>Go home</Link>
      </div>
    </main>
  );
}
