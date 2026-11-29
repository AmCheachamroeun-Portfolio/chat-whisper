import { expect, type Page } from '@playwright/test';

export const emulatorMode = process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true';
export const PASSWORD = 'emulator-pass-1';

export const reachable = (url: string) => fetch(url).then(() => true, () => false);

let counter = 0;
export const freshEmail = (name: string) => `${name}.${Date.now()}.${counter++}@example.com`;

export async function signUp(page: Page, email: string) {
  await page.goto('/sign-up');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/verify-email/);
}

/** Opens the verification link the Auth emulator would have emailed. */
export async function verifyEmail(page: Page, email: string) {
  let link: string | undefined;
  await expect.poll(async () => {
    const response = await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-chatwhisper/oobCodes');
    const { oobCodes } = (await response.json()) as { oobCodes: Array<{ email: string; oobLink: string; requestType: string }> };
    link = oobCodes.filter((c) => c.email === email && c.requestType === 'VERIFY_EMAIL').pop()?.oobLink;
    return !!link;
  }).toBe(true);
  expect((await fetch(link!)).ok).toBe(true);
  await page.getByRole('button', { name: 'I’ve verified my email' }).click();
}

export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}
