'use client';

import { ErrorView } from '@/features/shell/error-view';

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return <ErrorView reset={reset} className="flex-1" />;
}
