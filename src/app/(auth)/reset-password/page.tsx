import type { Metadata } from 'next';
import { ResetPasswordForm } from '@/features/auth/auth-screens';

export const metadata: Metadata = { title: 'Reset password' };

export default function Page() {
  return <ResetPasswordForm />;
}
