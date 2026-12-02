'use client';

import { ErrorView } from '@/features/shell/error-view';

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return <main className="flex min-h-dvh items-center justify-center px-4"><ErrorView reset={reset} className="glass-strong w-full max-w-md rounded-[30px]" /></main>;
}
