'use client';

import { ErrorView } from '@/features/shell/error-view';

export default function RootError({ reset }: { error: Error; reset: () => void }) {
  return <main className="flex min-h-dvh flex-col justify-center"><ErrorView reset={reset} /></main>;
}
