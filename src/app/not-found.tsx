import Link from 'next/link';
import { LogoMark } from '@/components/shared/logo';
import { buttonClass } from '@/components/ui/button';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-8 text-center">
      <LogoMark size={44} />
      <h1 className="text-2xl font-semibold">Page not found</h1>
      <p className="text-muted">The address may be mistyped, or the page no longer exists.</p>
      <Link href="/" className={buttonClass('secondary', 'sm')}>Go home</Link>
    </main>
  );
}
