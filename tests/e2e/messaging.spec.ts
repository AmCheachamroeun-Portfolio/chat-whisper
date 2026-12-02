/** Needs the full Emulator Suite (Auth, Firestore and Realtime Database). */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { emulatorMode, expectNoHorizontalOverflow, freshEmail, reachable, signUp, verifyEmail } from './helpers';

test.beforeEach(async () => {
  const ready = emulatorMode && (await reachable('http://127.0.0.1:8080')) && (await reachable('http://127.0.0.1:9000'));
  test.skip(!ready, 'Run with all emulators: npm run test:e2e:emulator');
});

async function newPerson(browser: Browser, name: string) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = freshEmail(name.toLowerCase());
  const username = `${name.toLowerCase()}_${Math.random().toString(36).slice(2, 8)}`;
  await signUp(page, email);
  await verifyEmail(page, email);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Display name').fill(name);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page).toHaveURL(/\/chats/);
  return { context, page, username, email };
}

const composer = (page: Page) => page.getByRole('textbox', { name: 'Message' });
const log = (page: Page) => page.getByRole('log', { name: 'Messages' });

async function send(page: Page, text: string) {
  await composer(page).fill(text);
  await page.getByRole('button', { name: 'Send message' }).click();
}

// A reply quotes the original, so the same words can appear twice. The original comes first.
const original = (page: Page, text: string) => log(page).getByText(text, { exact: true }).first();

async function act(page: Page, text: string, action: string) {
  await original(page, text).click({ button: 'right' });
  await page.getByRole('menuitem', { name: action }).click();
}

test('two people can talk in real time', async ({ browser }) => {
  test.setTimeout(150_000);
  const alice = await newPerson(browser, 'Alice');
  const bob = await newPerson(browser, 'Bob');

  await test.step('find a person and open one direct conversation', async () => {
    await alice.page.goto('/chats/new');
    await alice.page.getByRole('searchbox', { name: 'Search people by username' }).fill(bob.username);
    await alice.page.getByRole('button', { name: 'Message', exact: true }).click();
    await expect(alice.page).toHaveURL(/\/chats\/d_/);
  });
  const conversationUrl = alice.page.url();

  await test.step('send, receive and mark as read without duplicates', async () => {
    await send(alice.page, 'Hello Bob');
    await bob.page.goto('/chats');
    await bob.page.getByRole('link', { name: /Alice/ }).click();
    await expect(log(bob.page).getByText('Hello Bob', { exact: true })).toHaveCount(1);
    await expect(log(alice.page).getByLabel('Read', { exact: true })).toBeVisible();
    await expect(log(alice.page).getByText('Hello Bob', { exact: true })).toHaveCount(1);
  });

  await test.step('show typing while someone writes', async () => {
    await composer(bob.page).pressSequentially('typing now');
    await expect(alice.page.getByText('typing…')).toBeVisible();
    await composer(bob.page).fill('');
  });

  await test.step('reply and react', async () => {
    await act(bob.page, 'Hello Bob', 'Reply');
    await send(bob.page, 'Hi Alice');
    await expect(log(alice.page).getByText('Hi Alice', { exact: true })).toBeVisible();
    await log(alice.page).getByText('Hi Alice', { exact: true }).click({ button: 'right' });
    await alice.page.getByRole('menuitem', { name: 'React 👍' }).click();
    await expect(log(bob.page).getByRole('button', { name: '👍 1' })).toBeVisible();
  });

  await test.step('edit and delete own messages', async () => {
    await act(alice.page, 'Hello Bob', 'Edit');
    await composer(alice.page).fill('Hello again Bob');
    await composer(alice.page).press('Control+Enter');
    await expect(original(bob.page, 'Hello again Bob')).toBeVisible();
    await act(alice.page, 'Hello again Bob', 'Delete');
    await alice.page.getByRole('button', { name: 'Delete for everyone' }).click();
    await expect(log(bob.page).getByText('Message deleted').first()).toBeVisible();
  });

  await test.step('keep a draft', async () => {
    await composer(alice.page).fill('unfinished thought');
    await alice.page.waitForTimeout(600);
    await alice.page.reload();
    await expect(composer(alice.page)).toHaveValue('unfinished thought');
    await composer(alice.page).fill('');
  });

  await test.step('queue offline and deliver once on reconnect', async () => {
    await alice.context.setOffline(true);
    await send(alice.page, 'sent while offline');
    await expect(log(alice.page).getByLabel('Sending')).toBeVisible();
    await alice.context.setOffline(false);
    await expect(log(bob.page).getByText('sent while offline', { exact: true })).toHaveCount(1, { timeout: 30_000 });
  });

  await test.step('keep outsiders out', async () => {
    const cara = await newPerson(browser, 'Cara');
    await cara.page.goto(conversationUrl);
    await expect(cara.page.getByText('Conversation unavailable')).toBeVisible();
    await cara.context.close();
  });

  await test.step('stop messages after blocking', async () => {
    await alice.page.getByRole('button', { name: 'Conversation details' }).click();
    await alice.page.getByRole('button', { name: 'Block', exact: true }).click();
    await alice.page.getByRole('dialog').getByRole('button', { name: 'Block', exact: true }).click();
    await expect(bob.page.getByText('You can’t send messages in this conversation.')).toBeVisible();
  });

  await test.step('remove cached data on sign-out', async () => {
    await alice.page.goto('/settings');
    await alice.page.getByRole('button', { name: 'Sign out' }).click();
    await expect(alice.page).toHaveURL(/\/sign-in/);
    await alice.page.goto(conversationUrl);
    await expect(alice.page).toHaveURL(/\/sign-in/);
    await expect(alice.page.getByText('Hi Alice')).toHaveCount(0);
  });

  await alice.context.close();
  await bob.context.close();
});

test('group roles and screens on a phone', async ({ browser }) => {
  const owner = await newPerson(browser, 'Owner');
  const guest = await newPerson(browser, 'Guest');
  await owner.page.setViewportSize({ width: 390, height: 844 });

  await owner.page.goto('/chats/new');
  await owner.page.getByRole('button', { name: 'New group' }).click();
  await owner.page.getByLabel('Group name').fill('Weekend plans');
  await owner.page.getByRole('searchbox', { name: 'Search people by username' }).fill(guest.username);
  await owner.page.getByRole('checkbox', { name: 'Select Guest' }).click();
  await owner.page.getByRole('button', { name: 'Create group' }).click();
  await expect(log(owner.page).getByText('You created the group')).toBeVisible();
  await expectNoHorizontalOverflow(owner.page);

  await guest.page.goto('/chats');
  await guest.page.getByRole('link', { name: /Weekend plans/ }).click();
  await guest.page.getByRole('button', { name: 'Conversation details' }).click();
  await expect(guest.page.getByText('Members · 2')).toBeVisible();
  await expect(guest.page.getByRole('button', { name: 'Add', exact: true })).toHaveCount(0);

  for (const path of ['/chats', '/contacts', '/notifications', '/settings', '/settings/profile', '/settings/appearance']) {
    await owner.page.goto(path);
    await expect(owner.page.getByRole('heading').first()).toBeVisible();
    await expectNoHorizontalOverflow(owner.page);
  }
  await owner.context.close();
  await guest.context.close();
});

test('pins, Saved Messages and privacy choices', async ({ browser }) => {
  test.setTimeout(150_000);
  const alice = await newPerson(browser, 'Pia');
  const bob = await newPerson(browser, 'Quin');

  await alice.page.goto('/chats/new');
  await alice.page.getByRole('searchbox', { name: 'Search people by username' }).fill(bob.username);
  await alice.page.getByRole('button', { name: 'Message', exact: true }).click();
  await expect(alice.page).toHaveURL(/\/chats\/d_/);
  await send(alice.page, 'Meet at the north gate');

  await test.step('either person can pin a message, and the other sees it', async () => {
    await act(alice.page, 'Meet at the north gate', 'Pin');
    await expect(alice.page.getByRole('button', { name: /Pinned message: Meet at the north gate/ })).toBeVisible();
    await bob.page.goto('/chats');
    await bob.page.getByRole('link', { name: /Pia/ }).click();
    await expect(bob.page.getByRole('button', { name: /Pinned message: Meet at the north gate/ })).toBeVisible();
    await act(bob.page, 'Meet at the north gate', 'Unpin');
    await expect(alice.page.getByRole('button', { name: /Pinned message/ })).toHaveCount(0);
  });

  await test.step('Saved Messages is private and keeps what is forwarded to it', async () => {
    await alice.page.goto('/chats');
    await alice.page.getByRole('link', { name: /Saved Messages/ }).click();
    await expect(alice.page).toHaveURL(/\/chats\/s_/);
    await send(alice.page, 'Remember the spare key');
    await expect(log(alice.page).getByText('Remember the spare key', { exact: true })).toBeVisible();
    // Nobody else can open it, even with the address.
    await bob.page.goto(alice.page.url());
    await expect(log(bob.page).getByText('Remember the spare key')).toHaveCount(0);
  });

  await test.step('turning read receipts off stops them in both directions', async () => {
    await bob.page.goto('/settings/privacy');
    await bob.page.getByRole('switch', { name: 'Read receipts' }).click();
    await expect(bob.page.getByRole('switch', { name: 'Read receipts' })).not.toBeChecked();
    await alice.page.goto('/chats');
    await alice.page.getByRole('link', { name: /Quin/ }).click();
    await send(alice.page, 'Second message');
    await bob.page.goto(alice.page.url());
    await expect(log(bob.page).getByText('Second message', { exact: true })).toBeVisible();
    // Only the first message, read while receipts were on, shows as read.
    await expect(log(alice.page).getByLabel('Read', { exact: true })).toHaveCount(1);
  });

  await alice.context.close();
  await bob.context.close();
});
