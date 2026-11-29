import type { Metadata } from 'next';
import { VerifyEmailPanel } from '@/features/auth/auth-screens';
import { RequireSession } from '@/features/auth/guard';

export const metadata: Metadata = { title: 'Verify your email' };

export default function Page() {
  return (
    <RequireSession status="unverified">
      <VerifyEmailPanel />
    </RequireSession>
  );
}
