import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/shared/logo';
import { buttonClass } from '@/components/ui/button';
import { APP_NAME } from '@/lib/constants';
import { OPERATOR, operatorConfirmed } from '@/lib/legal';
import { cn } from '@/utils/cn';
import { LegalLinks } from './legal-links';

/** A detail only the operator can supply, shown as clearly missing until it is. */
export function Detail({ name, label }: { name: keyof typeof OPERATOR; label: string }) {
  return OPERATOR[name] ?? <mark className="rounded-[4px] bg-highlight px-1 text-ink">[To be confirmed: {label}]</mark>;
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-[19px] font-bold">{title}</h2>
      <div className="mt-3 space-y-3 text-muted [&_a]:font-medium [&_a]:text-accent-text [&_a]:underline [&_a]:underline-offset-2 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}

export function LegalPage({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh px-3 pt-safe pb-safe">
      <header className="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 px-3 py-4">
        <Link href="/" aria-label={`${APP_NAME} home`} className="rounded-control"><Logo /></Link>
        <Link href="/chats" className={cn(buttonClass('secondary', 'sm'), '!rounded-full')}>Open the app</Link>
      </header>
      <main className="glass-strong mx-auto max-w-2xl rounded-[30px] px-5 py-8 leading-relaxed [overflow-wrap:anywhere] md:px-10 md:py-10">
        <h1 className="text-[30px] leading-tight font-bold">{title}</h1>
        <p className="mt-2 text-muted">{intro}</p>
        {operatorConfirmed ? (
          <p className="mt-4 text-[14px] text-faint">In effect from <Detail name="effectiveDate" label="date" />.</p>
        ) : (
          <p role="note" className="mt-5 rounded-control border border-line-strong bg-raised px-4 py-3 text-[14px]">
            <strong className="font-semibold">Draft.</strong> The operator of this deployment has not yet confirmed some details. They are highlighted below.
          </p>
        )}
        {children}
      </main>
      <footer className="mx-auto max-w-2xl px-5 py-7 text-[13.5px] text-muted"><LegalLinks /></footer>
    </div>
  );
}
