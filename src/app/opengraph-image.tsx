import { ImageResponse } from 'next/og';
import { APP_NAME, TAGLINE } from '@/lib/constants';

export const alt = `${APP_NAME} — ${TAGLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: 96, background: 'linear-gradient(160deg, #0d111a, #16284a)', color: '#ecf0f8' }}>
        <svg width="128" height="128" viewBox="0 0 64 64">
          <path d="M29 15.5a14 14 0 0 0-9.4 24.4L17.5 48l9.6-4.9" fill="none" stroke="#ffffff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M35 48.5a14 14 0 0 0 9.4-24.4l2.1-8.1-9.6 4.9" fill="none" stroke="#b9d7ff" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div style={{ display: 'flex', fontSize: 40, marginTop: 40, color: '#8fb8ff' }}>{APP_NAME}</div>
        <div style={{ display: 'flex', fontSize: 72, marginTop: 12, letterSpacing: -2, maxWidth: 900, lineHeight: 1.1 }}>{TAGLINE}</div>
      </div>
    ),
    size,
  );
}
