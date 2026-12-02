'use client';

import dynamic from 'next/dynamic';
import { LogoMark } from '@/components/shared/logo';
import { Spinner } from '@/components/ui/spinner';

// The demo's times are relative to "now", so it is drawn in the browser only.
const DemoApp = dynamic(() => import('./demo-app').then((m) => m.DemoApp), {
  ssr: false,
  loading: () => (
    <div role="status" aria-label="Loading the demo" className="flex min-h-dvh flex-col items-center justify-center gap-5">
      <LogoMark size={48} />
      <Spinner size={18} />
    </div>
  ),
});

export const DemoLoader = () => <DemoApp />;
