'use client';

// Replaces the root layout, so it cannot rely on global styles.
export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeContent: 'center', minHeight: '100dvh', margin: 0, textAlign: 'center', padding: 24 }}>
        <h1>ChatWhisper couldn’t load</h1>
        <p>Please try again.</p>
        <button type="button" onClick={reset} style={{ justifySelf: 'center', padding: '10px 18px', borderRadius: 8, border: '1px solid #999', cursor: 'pointer' }}>Try again</button>
      </body>
    </html>
  );
}
