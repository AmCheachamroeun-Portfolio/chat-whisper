import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/shared/logo';
import { buttonClass } from '@/components/ui/button';
import { AppPreview } from '@/features/marketing/preview';
import { APP_NAME, TAGLINE } from '@/lib/constants';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const FEATURES = [
  ['Direct and group conversations', 'Find people by username. Groups have an owner, admins and members, so the right people manage them.'],
  ['More than text', 'Send photos, documents and voice messages. Reply, react, forward, edit your messages or delete them.'],
  ['Built for patchy connections', 'Messages you write offline wait on your device and send when you reconnect. Drafts stay where you left them.'],
  ['Your list, your order', 'Pin what matters, mute the busy ones, archive the finished ones and search the messages saved on your device.'],
  ['At home on every screen', 'Full-screen conversations on phones, side-by-side panes on larger displays, in light or dark.'],
] as const;

const PRIVACY = [
  ['Members only', 'Server-enforced rules let only the people in a conversation read it.'],
  ['Private attachments', 'Files in conversations open through short-lived links issued after a membership check. Profile and group photos are public.'],
  ['Your email stays yours', 'Other people see your username and profile, never your email address.'],
  ['You set the visibility', 'Hide your online status or last seen time, block people, and delete your account.'],
] as const;

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <header className="pt-safe mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-4">
        <Link href="/" aria-label={`${APP_NAME} home`}><Logo className="[&>span]:max-[420px]:sr-only" /></Link>
        <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
          <a href="#features" className="hidden h-9 items-center px-3 text-[14px] font-medium text-muted hover:text-ink sm:flex">Features</a>
          <a href="#privacy" className="hidden h-9 items-center px-3 text-[14px] font-medium text-muted hover:text-ink sm:flex">Privacy</a>
          <Link href="/sign-in" className={buttonClass('ghost', 'sm')}>Sign in</Link>
          <Link href="/sign-up" className={buttonClass('primary', 'sm')}>Create account</Link>
        </nav>
      </header>

      <main id="content">
        <section className="mx-auto max-w-6xl px-5 pt-12 pb-20 md:pt-20">
          <div className="max-w-2xl">
            <h1 className="text-[40px] leading-[1.05] font-semibold tracking-[-0.035em] md:text-[62px]">{TAGLINE}</h1>
            <p className="mt-5 max-w-xl text-[17px] text-muted md:text-[19px]">
              {APP_NAME} is a calm place to talk with the people you know, one to one or together, from your phone or your desk.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/sign-up" className={buttonClass('primary')}>Create your account</Link>
              <Link href="/sign-in" className={buttonClass('secondary')}>Sign in</Link>
            </div>
          </div>
          <div className="mt-12 md:mt-16"><AppPreview /></div>
        </section>

        <section id="features" aria-labelledby="features-title" className="border-t border-line bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-20 md:grid-cols-[1fr_2fr]">
            <h2 id="features-title" className="text-[28px] leading-tight font-semibold">Everything a conversation needs</h2>
            <dl className="divide-y divide-line border-y border-line">
              {FEATURES.map(([title, body]) => (
                <div key={title} className="grid gap-1.5 py-5 sm:grid-cols-[14rem_1fr] sm:gap-6">
                  <dt className="font-semibold">{title}</dt>
                  <dd className="text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="privacy" aria-labelledby="privacy-title" className="border-t border-line">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-20 md:grid-cols-[1fr_2fr]">
            <div>
              <h2 id="privacy-title" className="text-[28px] leading-tight font-semibold">Privacy, stated plainly</h2>
              <p className="mt-3 text-[14.5px] text-muted">
                {APP_NAME} is not end-to-end encrypted. Data is encrypted in transit and stored with cloud providers, and whoever operates this service can technically access it.
              </p>
            </div>
            <dl className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
              {PRIVACY.map(([title, body]) => (
                <div key={title} className="border-t-2 border-ink pt-3">
                  <dt className="font-semibold">{title}</dt>
                  <dd className="mt-1.5 text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <footer className="pb-safe border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8 text-[13.5px] text-faint">
          <Logo size={22} />
          <span>A portfolio project.</span>
          <span className="flex gap-4"><Link href="/sign-in" className="hover:text-ink">Sign in</Link><Link href="/sign-up" className="hover:text-ink">Create account</Link></span>
        </div>
      </footer>
    </div>
  );
}
