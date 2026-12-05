import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/shared/logo';
import { ConfigNotice } from '@/components/shared/config-notice';
import { AuthProvider } from '@/features/auth/auth-provider';
import { LegalLinks } from '@/features/marketing/legal-links';
import { isFirebaseConfigured } from '@/lib/env/client';

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  if (!isFirebaseConfigured) return <ConfigNotice />;
  return (
    <AuthProvider>
      <div className="flex min-h-dvh flex-col px-4 pt-safe pb-safe md:px-6">
        <header className="px-2 py-4 md:py-5"><Link href="/" aria-label="ChatWhisper home" className="inline-block rounded-control"><Logo /></Link></header>
        <main className="flex w-full flex-1 flex-col items-center justify-center pb-6 md:pb-16">
          <div className="glass-strong animate-rise w-full max-w-[26.5rem] rounded-[30px] px-6 py-8 md:px-9 md:py-9">{children}</div>
        </main>
        <footer className="flex justify-center pb-5 text-[13px] text-muted"><LegalLinks /></footer>
      </div>
    </AuthProvider>
  );
}
