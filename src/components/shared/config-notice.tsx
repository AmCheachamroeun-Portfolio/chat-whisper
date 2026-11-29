import Link from 'next/link';
import { missingClientVariables } from '@/lib/env/client';
import { Logo } from './logo';

/** Shown instead of any account screen until real configuration is provided. */
export function ConfigNotice() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-16">
      <Link href="/" className="mb-10 self-start"><Logo /></Link>
      <h1 className="text-2xl font-semibold">Connect Firebase to continue</h1>
      <p className="mt-3 text-muted">
        This copy of ChatWhisper isn’t configured yet. Add these values to <code>.env.local</code>, then restart the server.
      </p>
      <ul className="mt-5 divide-y divide-line rounded-surface border border-line bg-surface">
        {missingClientVariables.map((name) => (
          <li key={name} className="px-4 py-2.5 font-mono text-[13px] [overflow-wrap:anywhere]">{name}</li>
        ))}
      </ul>
      <p className="mt-5 text-[14px] text-faint">
        Step-by-step instructions are in <code>docs/SETUP.md</code>. To try the app without a Firebase project, run{' '}
        <code>npm run emulators</code> and <code>npm run dev:emulator</code>.
      </p>
    </main>
  );
}
