/** Needs the Auth emulator only. */
import { expect, test } from '@playwright/test';
import { emulatorMode, expectNoHorizontalOverflow, freshEmail, reachable, signUp } from './helpers';

test.beforeEach(async () => {
  test.skip(!emulatorMode || !(await reachable('http://127.0.0.1:9099')), 'Run with the Auth emulator: npm run test:e2e:emulator');
});

test('sends signed-out visitors to sign in and remembers where they were going', async ({ page }) => {
  await page.goto('/settings/privacy');
  await expect(page).toHaveURL('/sign-in?next=%2Fsettings%2Fprivacy');
  await expectNoHorizontalOverflow(page);
});

test('validates registration before contacting the server', async ({ page }) => {
  await page.goto('/sign-up');
  await page.getByLabel('Email').fill('not-an-email');
  await page.getByLabel('Password').fill('short');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByText('Enter a valid email address.')).toBeVisible();
  await expect(page.getByText('Use at least 8 characters.')).toBeVisible();
});

test('registers, holds unverified accounts outside the app, and signs out', async ({ page }) => {
  const email = freshEmail('verify');
  await signUp(page, email);
  await expect(page.getByText(email)).toBeVisible();
  await page.goto('/chats');
  await expect(page).toHaveURL(/\/verify-email/);
  await page.getByRole('button', { name: 'I’ve verified my email' }).click();
  await expect(page.getByText('Not verified yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Use a different account' }).click();
  await expect(page).toHaveURL(/\/sign-in/);
});

test('rejects wrong credentials with a neutral message', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Email').fill(freshEmail('nobody'));
  await page.getByLabel('Password').fill('wrong-pass-1');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'don’t match' })).toBeVisible();
});

test('confirms a password reset without revealing whether the account exists', async ({ page }) => {
  await page.goto('/reset-password');
  await page.getByLabel('Email').fill(freshEmail('unknown'));
  await page.getByRole('button', { name: 'Send reset link' }).click();
  await expect(page.getByText('If an account exists for that address')).toBeVisible();
});
