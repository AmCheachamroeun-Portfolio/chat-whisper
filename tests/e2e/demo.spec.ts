import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow } from './helpers';

test.describe('guest demo', () => {
  test('works without an account and keeps everything inside the site', async ({ page, baseURL }) => {
    const problems: string[] = [];
    const outside: string[] = [];
    const writes: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('request', (r) => {
      const url = new URL(r.url());
      if (url.protocol.startsWith('http') && url.origin !== new URL(baseURL!).origin) outside.push(r.url());
      if (r.method() !== 'GET' && r.method() !== 'HEAD') writes.push(`${r.method()} ${r.url()}`);
    });

    await page.goto('/');
    await page.getByRole('link', { name: 'Try the demo' }).first().click();
    await expect(page.getByText('Fictional people and automatic replies.').or(page.getByText('Nothing is sent.')).filter({ visible: true })).toBeVisible();

    const list = page.getByRole('navigation', { name: 'Conversations' });
    await list.getByRole('link', { name: /Weekend hikers/ }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill('A message that stays in this tab');
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByRole('log', { name: 'Messages' }).getByText('A message that stays in this tab')).toBeVisible();
    await expectNoHorizontalOverflow(page);

    await page.waitForLoadState('networkidle');
    expect(outside).toEqual([]);
    expect(writes).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('remembers the chosen wallpaper and text size on this device', async ({ page }) => {
    await page.goto('/demo');
    await page.getByRole('button', { name: 'Appearance' }).click();
    const dialog = page.getByRole('dialog', { name: 'Appearance' });
    await dialog.getByText('Ridge', { exact: true }).click();
    await dialog.getByText('Large', { exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'ridge');
    await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-wallpaper', 'ridge');
    await expect(page.locator('html')).toHaveAttribute('data-text', 'large');
  });

  for (const [device, cores] of [['a capable', 8], ['a low-power', 2]] as const) {
    test(`chooses suitable panels on ${device} device`, async ({ page }) => {
      await page.addInitScript((n) => Object.defineProperties(navigator, { hardwareConcurrency: { get: () => n }, deviceMemory: { get: () => 8 } }), cores);
      await page.goto('/demo');
      const filter = () => page.locator('.glass').first().evaluate((el) => getComputedStyle(el).backdropFilter);
      await page.getByRole('button', { name: 'Appearance' }).click();
      const toggle = page.getByRole('dialog', { name: 'Appearance' }).getByRole('switch', { name: 'Reduce transparency' });
      if (cores > 2) {
        expect(await filter()).toContain('blur');
        await toggle.click();
      } else {
        await expect(toggle).toBeDisabled();
      }
      await expect(toggle).toBeChecked();
      await expect.poll(filter).toBe('none');
    });
  }

  test('can be used from the keyboard', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Shortcuts are for devices with a keyboard.');
    await page.goto('/demo');
    const heading = page.getByRole('main').getByRole('heading', { level: 1 });
    await expect(heading).toHaveText('Weekend hikers');

    await page.keyboard.press('Control+/');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeHidden();

    await page.keyboard.press('Control+k');
    await expect(page.getByRole('searchbox', { name: 'Search conversations' })).toBeFocused();

    await page.keyboard.press('Alt+ArrowDown');
    await expect(heading).not.toHaveText('Weekend hikers');
    await page.keyboard.press('Alt+ArrowUp');
    await expect(heading).toHaveText('Weekend hikers');

    await page.keyboard.press('Control+Shift+F');
    await expect(page.getByRole('searchbox', { name: 'Search this conversation' })).toBeFocused();
  });

  test('opens, moves through and closes message actions from the keyboard', async ({ page, isMobile }) => {
    test.skip(isMobile, 'Touch users long-press the message instead.');
    await page.goto('/demo');
    await expect(page.getByRole('region', { name: 'Chat list' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Conversations' }).getByRole('link', { name: /Weekend hikers/ }).click();
    const more = page.getByRole('button', { name: 'More actions' }).last();
    await more.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByRole('menu', { name: 'Message actions' });
    const first = menu.getByRole('menuitem').first();
    await expect(first).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu.getByRole('menuitem').nth(1)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(more).toBeFocused();

    await page.keyboard.press('Enter');
    await menu.getByRole('menuitem', { name: 'Delete', exact: true }).focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: 'Close' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(more).toBeFocused();
  });

  for (const [name, width, height] of [['a small phone', 320, 568], ['a phone on its side', 844, 390], ['a 200% zoomed window', 720, 450]] as const) {
    test(`fits ${name}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto('/demo');
      await expectNoHorizontalOverflow(page);
      const row = page.getByRole('navigation', { name: 'Conversations' }).getByRole('link', { name: /Weekend hikers/ });
      await row.click();
      await expect(page.getByRole('textbox', { name: 'Message' })).toBeInViewport();
      await expectNoHorizontalOverflow(page);
    });
  }
});
