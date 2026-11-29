import type { Metadata } from 'next';
import { OnboardingForm } from '@/features/auth/auth-screens';
import { RequireSession } from '@/features/auth/guard';

export const metadata: Metadata = { title: 'Set up your profile' };

export default function Page() {
  return (
    <RequireSession status="onboarding">
      <OnboardingForm />
    </RequireSession>
  );
}
