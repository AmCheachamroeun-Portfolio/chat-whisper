import { expect, test } from '@playwright/test';
import { emulatorMode, expectNoHorizontalOverflow } from './helpers';

const configured = emulatorMode || !!process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

test.describe('without service credentials', () => {
  test.skip(configured, 'Firebase is configured for this run.');

  for (const path of ['/sign-in', '/sign-up', '/chats', '/settings/profile']) {
    test(`${path} explains what to configure instead of pretending to work`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { name: 'Connect Firebase to continue' })).toBeVisible();
      await expect(page.getByText('NEXT_PUBLIC_FIREBASE_API_KEY')).toBeVisible();
      await expectNoHorizontalOverflow(page);
    });
  }
});
