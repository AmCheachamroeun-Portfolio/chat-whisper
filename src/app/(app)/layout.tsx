import type { Metadata } from 'next';
import { ConfigNotice } from '@/components/shared/config-notice';
import { AuthProvider } from '@/features/auth/auth-provider';
import { RequireSession } from '@/features/auth/guard';
import { AppShell } from '@/features/shell/app-shell';
import { isFirebaseConfigured } from '@/lib/env/client';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  if (!isFirebaseConfigured) return <ConfigNotice />;
  return (
    <AuthProvider>
      <RequireSession status="ready">
        <AppShell>{children}</AppShell>
      </RequireSession>
    </AuthProvider>
  );
}
