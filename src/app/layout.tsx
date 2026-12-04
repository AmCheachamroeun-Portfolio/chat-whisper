import '@fontsource-variable/instrument-sans/wght.css';
import './globals.css';
import type { Metadata, Viewport } from 'next';
import { Toaster } from '@/components/ui/toaster';
import { PwaClient } from '@/features/pwa/pwa-client';
import { APP_NAME, TAGLINE } from '@/lib/constants';
import { appUrl } from '@/lib/env/client';
import { themeBootstrap } from '@/lib/theme';

const description =
  'ChatWhisper is a real-time messaging app for direct and group conversations, with photos, files and voice messages.';

export const metadata: Metadata = {
  metadataBase: new URL(appUrl()),
  title: { default: `${APP_NAME} — ${TAGLINE}`, template: `%s · ${APP_NAME}` },
  description,
  applicationName: APP_NAME,
  openGraph: { type: 'website', siteName: APP_NAME, title: `${APP_NAME} — ${TAGLINE}`, description, url: '/' },
  twitter: { card: 'summary_large_image', title: APP_NAME, description },
  appleWebApp: { title: APP_NAME, capable: true, statusBarStyle: 'default' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#e9edf5' },
    { media: '(prefers-color-scheme: dark)', color: '#0d111a' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body>
        {children}
        <Toaster />
        <PwaClient />
      </body>
    </html>
  );
}
