import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/shared/logo';
import { buttonClass } from '@/components/ui/button';
import { LegalLinks } from '@/features/marketing/legal-links';
import { AppPreview } from '@/features/marketing/preview';
import { APP_NAME, TAGLINE } from '@/lib/constants';
import { WALLPAPERS } from '@/lib/theme';
import { cn } from '@/utils/cn';

export const metadata: Metadata = { alternates: { canonical: '/' } };

const FEATURES = [
  ['Direct and group conversations', 'Find people by username. Groups have an owner, admins and members.'],
  ['More than text', 'Photos, videos, documents and voice messages. Reply, react, forward, edit or delete.'],
  ['Patient with patchy connections', 'Messages written offline wait on your device and send when you reconnect.'],
  ['Your list, your order', 'Pin, mute and archive. Search conversations, and find shared photos, files and links.'],
  ['At home on your device', 'Install it from a supporting browser, and pick a look that is easy on your eyes.'],
] as const;

const PRIVACY = [
  ['Members only', 'Server-enforced rules let only the people in a conversation read it.'],
  ['Private attachments', 'Files in conversations open through short-lived links issued after a membership check. Profile and group photos are public.'],
  ['Your email stays yours', 'Other people see your username and profile, never your email address.'],
  ['You set the visibility', 'Hide your online status or last seen time, block people, and delete your account.'],
] as const;

const pill = 'h-12 !rounded-full px-6 text-[16px]';

export default function LandingPage() {
  return (
    <div className="min-h-dvh">
      <a href="#content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">Skip to content</a>
      <header className="pt-safe sticky top-0 z-30 px-3">
        <div className="glass mx-auto mt-2.5 flex max-w-5xl flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[28px] py-2 pr-2 pl-4">
          <Link href="/" aria-label={`${APP_NAME} home`} className="rounded-control"><Logo className="[&>span]:max-[420px]:sr-only" /></Link>
          <nav aria-label="Main" className="ml-auto flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
            <a href="#features" className="hidden h-9 items-center rounded-full px-3 text-[14px] font-medium text-muted hover:bg-hover hover:text-ink sm:flex">Features</a>
            <a href="#privacy" className="hidden h-9 items-center rounded-full px-3 text-[14px] font-medium text-muted hover:bg-hover hover:text-ink sm:flex">Privacy</a>
            <Link href="/sign-in" className={cn(buttonClass('ghost', 'sm'), '!rounded-full')}>Sign in</Link>
            <Link href="/sign-up" className={cn(buttonClass('primary', 'sm'), '!rounded-full')}>Create account</Link>
          </nav>
        </div>
      </header>

      <main id="content" className="px-3">
        <section className="mx-auto max-w-5xl pt-16 pb-16 text-center md:pt-24 md:pb-24">
          <h1 className="mx-auto max-w-3xl text-[44px] leading-[1.02] font-bold !tracking-[-0.04em] md:text-[76px]">{TAGLINE}</h1>
          <p className="mx-auto mt-5 max-w-lg px-2 text-[17px] text-muted md:text-[20px]">
            A calm place to talk with the people you know, one to one or together, from your phone or your desk.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <Link href="/sign-up" className={cn(buttonClass('primary'), pill)}>Create your account</Link>
            <Link href="/demo" className={cn(buttonClass('secondary'), pill)}>Try the demo</Link>
          </div>
          <div className="mt-12 md:mt-16"><AppPreview /></div>
        </section>

        <section id="features" aria-labelledby="features-title" className="glass-strong mx-auto grid max-w-5xl scroll-mt-24 gap-10 rounded-[32px] px-6 py-10 md:grid-cols-2 md:px-12 md:py-14">
          <div>
            <h2 id="features-title" className="text-[30px] leading-tight font-bold">Everything a conversation needs</h2>
            <dl className="mt-7 space-y-6">
              {FEATURES.map(([title, body]) => (
                <div key={title}>
                  <dt className="font-semibold">{title}</dt>
                  <dd className="mt-1 text-muted">{body}</dd>
                </div>
              ))}
            </dl>
          </div>
          <figure className="m-0 self-center">
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Wallpapers">
              {WALLPAPERS.filter((w) => w.id !== 'plain').map(({ id, name }) => (
                <li key={id} className="relative aspect-[4/5] overflow-hidden rounded-[22px] border border-line shadow-bubble">
                  <span aria-hidden="true" className="absolute inset-0 bg-cover bg-center dark:hidden" style={{ backgroundImage: `url('/wallpapers/${id}-light.svg')` }} />
                  <span aria-hidden="true" className="absolute inset-0 hidden bg-cover bg-center dark:block" style={{ backgroundImage: `url('/wallpapers/${id}-dark.svg')` }} />
                  <span aria-hidden="true" className="absolute top-1/2 left-3 h-7 w-3/5 rounded-[14px] rounded-bl-[5px] bg-other shadow-bubble" />
                  <span aria-hidden="true" className="absolute top-[calc(50%+2.25rem)] right-3 h-7 w-1/2 rounded-[14px] rounded-br-[5px] bg-own shadow-bubble" />
                  <span className="glass absolute bottom-3 left-3 rounded-full px-3 py-1 text-[12.5px] font-semibold">{name}</span>
                </li>
              ))}
            </ul>
            <figcaption className="mt-4 text-center text-[14px] text-muted">Six wallpapers, or none. Light and dark.</figcaption>
          </figure>
        </section>

        <section id="privacy" aria-labelledby="privacy-title" className="glass-strong mx-auto mt-3 max-w-5xl scroll-mt-24 rounded-[32px] px-6 py-10 md:px-12 md:py-14">
          <h2 id="privacy-title" className="text-[30px] leading-tight font-bold">Privacy, stated plainly</h2>
          <p className="mt-3 max-w-2xl text-muted">
            {APP_NAME} is not end-to-end encrypted. Data is encrypted in transit and stored with cloud providers, and whoever operates this service can technically access it.
          </p>
          <dl className="mt-9 grid gap-x-12 gap-y-7 sm:grid-cols-2">
            {PRIVACY.map(([title, body]) => (
              <div key={title}>
                <dt className="font-semibold">{title}</dt>
                <dd className="mt-1 text-muted">{body}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>

      <footer className="pb-safe mt-10">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-8 text-[13.5px] text-muted">
          <Logo size={22} />
          <span>A portfolio project.</span>
          <span className="flex flex-wrap gap-4"><Link href="/demo" className="hover:text-ink">Demo</Link><Link href="/sign-in" className="hover:text-ink">Sign in</Link><Link href="/sign-up" className="hover:text-ink">Create account</Link><LegalLinks className="gap-x-4" /></span>
        </div>
      </footer>
    </div>
  );
}
