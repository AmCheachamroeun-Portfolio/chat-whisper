'use client';

import { TriangleAlert } from 'lucide-react';
import { useSetupProblems } from '@/lib/firebase/listener-errors';

/**
 * Appears only when a read of the person's own data is refused, which means the Firebase
 * project online is older than this app. Without it the screens just look empty.
 */
export function SetupStatus() {
  const failures = useSetupProblems((s) => s.failures);
  const names = Object.keys(failures);
  if (names.length === 0) return null;
  const index = names.some((n) => failures[n] === 'index');
  const rules = names.some((n) => failures[n] === 'rules');
  return (
    <div role="alert" className="pt-safe flex shrink-0 justify-center px-3">
      <p className="glass-strong mt-2 flex max-w-2xl items-start gap-2 rounded-[18px] px-4 py-2 text-[13px] font-medium">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" />
        <span>
          Some of your data can’t be loaded ({names.join(', ')}).{' '}
          {rules && 'The security rules in your Firebase project look older than this app. '}
          {index && 'A database index is missing or still building. '}
          The site owner needs to publish the current rules and indexes; the browser console has the details.
        </span>
      </p>
    </div>
  );
}
