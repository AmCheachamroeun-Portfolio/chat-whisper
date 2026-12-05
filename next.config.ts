import type { NextConfig } from 'next';

const isDev = process.env.NODE_ENV !== 'production';
const useEmulators = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
const authFrame = authDomain && !authDomain.startsWith('YOUR_') ? `https://${authDomain}` : '';
const emulatorSources = useEmulators
  ? 'http://127.0.0.1:* ws://127.0.0.1:* http://localhost:* ws://localhost:*'
  : '';

// reCAPTCHA is only allowed in builds that turn App Check on.
const appCheckKey = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY?.trim();
const appCheck = !!appCheckKey && !appCheckKey.startsWith('YOUR_') && !useEmulators;
const recaptchaScripts = appCheck ? 'https://www.google.com/recaptcha/ https://www.gstatic.com/recaptcha/' : '';
const recaptchaFrames = appCheck ? 'https://www.google.com/recaptcha/ https://recaptcha.google.com/recaptcha/' : '';
const recaptchaConnect = appCheck ? 'https://www.google.com/recaptcha/' : '';

// Next.js and the theme bootstrap rely on inline scripts, so script-src keeps
// 'unsafe-inline'. See docs/SECURITY.md for the trade-off and the nonce upgrade path.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${isDev ? "'unsafe-eval'" : ''} https://apis.google.com https://*.firebaseio.com https://*.firebasedatabase.app ${recaptchaScripts} ${emulatorSources}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://res.cloudinary.com https://api.cloudinary.com https://*.googleusercontent.com",
  "media-src 'self' blob: https://res.cloudinary.com https://api.cloudinary.com",
  "font-src 'self'",
  `connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebasedatabase.app wss://*.firebasedatabase.app https://api.cloudinary.com https://res.cloudinary.com ${recaptchaConnect} ${emulatorSources} ${isDev ? 'ws://localhost:*' : ''}`,
  `frame-src 'self' ${authFrame} https://*.firebaseapp.com https://*.firebaseio.com https://*.firebasedatabase.app ${recaptchaFrames} ${emulatorSources}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev || useEmulators ? [] : ['upgrade-insecure-requests']),
].join('; ');

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp.replace(/\s{2,}/g, ' ') },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), geolocation=(), microphone=(self), payment=()' },
  // Required for the Google sign-in popup to report back to this window.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // Bundle the Admin SDK instead of require()-ing it at runtime: its jwks-rsa dependency
  // requires the ESM-only `jose`, which Vercel's runtime refuses (ERR_REQUIRE_ESM).
  transpilePackages: ['firebase-admin'],
  async headers() {
    return [
      { source: '/(.*)', headers: securityHeaders },
      { source: '/api/:path*', headers: [{ key: 'Cache-Control', value: 'private, no-store' }] },
      // The worker is re-checked on every visit, or updates could be delayed.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
      ...['chats', 'contacts', 'settings', 'notifications', 'onboarding', 'verify-email', 'invite'].map((segment) => ({
        source: `/${segment}/:path*`,
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      })),
    ];
  },
};

export default nextConfig;
