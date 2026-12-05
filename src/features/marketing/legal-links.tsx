import Link from 'next/link';
import { cn } from '@/utils/cn';

export function LegalLinks({ className }: { className?: string }) {
  return (
    <span className={cn('flex flex-wrap gap-x-4 gap-y-1', className)}>
      <Link href="/privacy" className="rounded-control underline-offset-2 hover:text-ink hover:underline">Privacy policy</Link>
      <Link href="/terms" className="rounded-control underline-offset-2 hover:text-ink hover:underline">Terms of use</Link>
    </span>
  );
}
