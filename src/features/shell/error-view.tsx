'use client';

import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';

export function ErrorView({ reset, className }: { reset: () => void; className?: string }) {
  return (
    <EmptyState title="Something went wrong" className={className} action={<Button size="sm" onClick={reset}>Try again</Button>}>
      This screen couldn’t be shown. Your messages are not affected.
    </EmptyState>
  );
}
