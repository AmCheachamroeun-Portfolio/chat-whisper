/**
 * A one-line script naming the current build. The service worker imports it, so a
 * new deployment is noticed by tabs that are still running the previous one.
 */
export const dynamic = 'force-static';

const build = (process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now())).replace(/[^A-Za-z0-9]/g, '').slice(0, 16);

export function GET() {
  return new Response(`self.CW_BUILD=${JSON.stringify(build)};\n`, {
    headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
