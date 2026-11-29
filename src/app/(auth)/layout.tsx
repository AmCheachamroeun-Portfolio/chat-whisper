import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/shared/logo';
import { ConfigNotice } from '@/components/shared/config-notice';
import { AuthProvider } from '@/features/auth/auth-provider';
import { isFirebaseConfigured } from '@/lib/env/client';

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  if (!isFirebaseConfigured) return <ConfigNotice />;
  return (
    <AuthProvider>
      <div className="flex min-h-dvh flex-col px-6 pt-safe pb-safe">
        <header className="py-5"><Link href="/" aria-label="ChatWhisper home"><Logo /></Link></header>
        <main className="animate-rise mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center pb-16">{children}</main>
      </div>
    </AuthProvider>
  );
}
