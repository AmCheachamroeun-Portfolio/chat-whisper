import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers';

test.describe('landing page', () => {
  test('introduces the app and links to the account screens without errors', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Conversations, beautifully connected.');
    await expect(page.getByRole('link', { name: 'Create your account' })).toHaveAttribute('href', '/sign-up');
    await expect(page.getByText('is not end-to-end encrypted')).toBeVisible();
    await page.waitForLoadState('networkidle');
    expect(problems).toEqual([]);
  });

  for (const width of [320, 390, 768, 1024, 1440]) {
    test(`fits a ${width}px screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto('/');
      await expectNoHorizontalOverflow(page);
    });
  }

  for (const path of ['/', '/privacy', '/terms']) {
    test(`keeps ${path} usable with text at double size on a small phone`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      await page.addStyleTag({ content: 'html { font-size: 200% !important }' });
      await expectNoHorizontalOverflow(page);
    });
  }

  test('follows the system theme and a saved choice', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await page.evaluate(() => localStorage.setItem('cw:theme', 'light'));
    await page.reload();
    await expect(page.locator('html')).not.toHaveClass(/dark/);
  });

  test('offers a skip link to keyboard users', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  });
});

test.describe('platform behaviour', () => {
  test('publishes robots, sitemap, manifest and icons', async ({ request }) => {
    expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /chats');
    expect(await (await request.get('/sitemap.xml')).text()).toContain('<urlset');
    const manifest = await (await request.get('/manifest.webmanifest')).json();
    for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
    expect((await request.get('/opengraph-image')).headers()['content-type']).toContain('image/png');
  });

  test('sends security headers and keeps private pages out of search', async ({ request }) => {
    const headers = (await request.get('/')).headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['strict-transport-security']).toContain('max-age');
    expect(headers['x-powered-by']).toBeUndefined();
    expect((await request.get('/chats')).headers()['x-robots-tag']).toContain('noindex');
  });

  test('refuses every API operation without a session, and never caches the answer', async ({ request }) => {
    const calls = [
      request.post('/api/profile', { data: {} }), request.patch('/api/profile', { data: {} }),
      request.get('/api/username?username=someone'), request.post('/api/conversations/direct', { data: {} }),
      request.post('/api/groups', { data: {} }), request.post('/api/groups/abc', { data: {} }),
      request.post('/api/messages/delete', { data: {} }), request.post('/api/messages/forward', { data: {} }),
      request.post('/api/blocks', { data: {} }), request.post('/api/media/sign', { data: {} }),
      request.post('/api/media/complete', { data: {} }), request.get('/api/media/abc'),
      request.get('/api/media/abc/thumbnail'), request.post('/api/messages/pin', { data: {} }),
      request.post('/api/conversations/saved'),
      request.delete('/api/account'), request.post('/api/presence/sync'),
    ];
    for (const response of await Promise.all(calls)) {
      expect(response.status(), response.url()).toBe(401);
      expect(response.headers()['cache-control']).toContain('no-store');
    }
  });

  test('explains being offline, keeps no private responses, and comes back', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'Only Chromium lets the test take a service worker offline.');
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    await page.waitForLoadState('networkidle');
    const cached = await page.evaluate(async () => {
      const paths: string[] = [];
      for (const name of await caches.keys()) {
        for (const request of await (await caches.open(name)).keys()) paths.push(new URL(request.url).pathname);
      }
      return paths;
    });
    expect(cached).toContain('/offline.html');
    expect(cached.filter((path) => path === '/' || path.startsWith('/api/') || path.startsWith('/chats'))).toEqual([]);

    await context.setOffline(true);
    await page.goto('/chats');
    await expect(page.getByText('You’re offline')).toBeVisible();
    await context.setOffline(false);
    await expect(page.getByText('You’re offline')).toBeHidden({ timeout: 15_000 });
  });

  test('shows a helpful page for unknown addresses', async ({ page }) => {
    const response = await page.goto('/no-such-page');
    expect(response?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});
