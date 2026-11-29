import type { Metadata } from 'next';
import { SignUpForm } from '@/features/auth/auth-screens';
import { RequireSession } from '@/features/auth/guard';

export const metadata: Metadata = { title: 'Create account' };

export default function Page() {
  return (
    <RequireSession status="signed-out">
      <SignUpForm />
    </RequireSession>
  );
}
