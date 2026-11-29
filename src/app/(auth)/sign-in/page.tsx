import type { Metadata } from 'next';
import { SignInForm } from '@/features/auth/auth-screens';
import { RequireSession } from '@/features/auth/guard';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <RequireSession status="signed-out">
      <SignInForm />
    </RequireSession>
  );
}
