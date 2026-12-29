/**
 * The rest of the demo on the real server, on a phone-sized screen: a stranger
 * is not named, one-tap patient setup, help request, notes, reminders,
 * settings, PIN, withdrawing consent and deleting the account.
 */
import { devices, expect, test, type Page } from '@playwright/test';
import path from 'path';
import { fileURLToPath } from 'url';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');
const PASSWORD = 'CorrectHorse9';

test('everything else a demo needs', async ({ browser }) => {
  test.setTimeout(150_000);
  const email = `more${Date.now()}@example.com`;
  const phone = { ...devices['Pixel 7'], permissions: ['camera'] };
  const problems: string[] = [];
  const watch = (p: Page) => {
    p.on('pageerror', (e) => problems.push(e.message));
    p.on('response', (r) => {
      if (r.status() >= 500) problems.push(`${r.status()} ${r.url()}`);
    });
  };

  // ---------------- Caregiver, on a phone
  const care = await browser.newContext(phone);
  const cg = await care.newPage();
  watch(cg);
  const openMenu = async (name: string) => {
    await cg.getByRole('button', { name: 'Open menu' }).click();
    await cg.getByRole('navigation').getByRole('link', { name }).first().click();
  };
  await cg.goto('/register');
  await cg.getByLabel('Your name').fill('Asha');
  await cg.getByLabel('Email').fill(email);
  await cg.getByLabel('Password').fill(PASSWORD);
  await cg.getByRole('button', { name: 'Create account' }).click();
  await cg.getByLabel('Add a patient').fill('Ravi');
  await cg.getByRole('button', { name: 'Add patient' }).click();
  await cg.getByRole('link', { name: 'Ravi' }).click();

  await openMenu('People');
  await cg.getByRole('button', { name: 'Add a familiar person' }).click();
  await cg.getByLabel('Name', { exact: true }).fill('Priya');
  await cg.getByLabel('Relationship to the patient').fill('daughter');
  await cg.getByLabel('Who gave consent').fill('Priya');
  await cg.getByLabel(/I confirm consent was given/).check();
  await cg.getByRole('button', { name: 'Save person' }).click();
  await expect(cg.getByRole('heading', { name: 'Priya' })).toBeVisible();
  await cg.getByLabel('Upload photos').setInputFiles(path.join(fixtures, 'person-1.jpg'));
  await cg.getByRole('button', { name: 'Check and add photos' }).click();
  await expect(cg.getByText(/person-1\.jpg: added/)).toBeVisible({ timeout: 30_000 });

  // Set a PIN.
  await openMenu('Settings');
  await cg.getByLabel('PIN', { exact: true }).fill('2580');
  await cg.getByRole('button', { name: 'Set PIN' }).click();
  await expect(cg.getByText('PIN saved.')).toBeVisible();

  const device = await browser.newContext(phone);
  const pt = await device.newPage();
  watch(pt);
  await pt.goto('/login');
  await pt.getByLabel('Email').fill(email);
  await pt.getByLabel('Password').fill(PASSWORD);
  await pt.getByRole('button', { name: 'Sign in' }).click();
  await pt.getByRole('link', { name: 'Ravi' }).click();
  await pt.getByRole('button', { name: 'Open menu' }).click();
  await pt.getByRole('navigation').getByRole('link', { name: 'Settings' }).click();
  await pt.getByRole('button', { name: 'Use this device for the patient' }).click();
  await pt.getByRole('button', { name: 'Yes, switch this device' }).click();
  await expect(pt.getByRole('button', { name: 'Who is this?' })).toBeEnabled({ timeout: 20_000 });

  // The app can be closed and opened again without signing in.
  await pt.reload();
  await expect(pt.getByRole('button', { name: 'Who is this?' })).toBeEnabled({ timeout: 20_000 });

  // ---------------- Patient asks for help
  await pt.getByRole('banner').getByRole('button', { name: 'Ask my caregiver' }).click();
  await expect(pt.getByRole('banner').getByRole('status')).toBeVisible();
  await pt.getByRole('button', { name: 'OK', exact: true }).click();

  // ---------------- Note and reminder
  await pt.goto('/patient/write?kind=note');
  await pt.getByLabel('Write here').fill('Water the plants');
  await pt.getByRole('button', { name: 'Save' }).click();
  await pt.getByRole('button', { name: 'Yes, save it' }).click();
  await expect(pt.getByRole('heading', { name: 'Saved.' })).toBeVisible();
  await pt.goto('/patient/write?kind=reminder');
  await pt.getByLabel('Write here').fill('Call Arjun');
  await pt.getByLabel('When? (optional)').fill('2030-01-01T10:00');
  await pt.getByRole('button', { name: 'Save' }).click();
  await pt.getByRole('button', { name: 'Yes, save it' }).click();
  await pt.getByRole('link', { name: 'See my notes' }).click();
  await expect(pt.getByText('Water the plants')).toBeVisible();
  await expect(pt.getByText('Call Arjun')).toBeVisible();

  // ---------------- Largest text keeps the page inside the screen
  await pt.goto('/patient/settings');
  await pt.getByRole('button', { name: 'Largest' }).click();
  await pt.getByRole('button', { name: 'Dark' }).click();
  await pt.goto('/patient');
  await expect(pt.getByRole('button', { name: 'Who is this?' })).toBeEnabled({ timeout: 20_000 });
  const overflow = await pt.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  // ---------------- Caregiver sees the help request, then withdraws consent
  await openMenu('Overview');
  await expect(cg.getByRole('heading', { name: 'Asked for help' })).toBeVisible({ timeout: 40_000 });
  await cg.getByRole('button', { name: 'Mark as handled' }).first().click();
  await expect(cg.getByRole('heading', { name: 'Asked for help' })).toBeHidden();
  await openMenu('People');
  await cg.getByRole('link', { name: /Priya/ }).click();
  await cg.getByRole('button', { name: 'Withdraw consent' }).click();
  await cg.getByRole('button', { name: 'Withdraw consent' }).click();
  await expect(cg.getByText('Consent was withdrawn', { exact: false }).first()).toBeVisible();

  // ---------------- The same face must no longer be named
  await pt.getByRole('button', { name: 'Who is this?' }).click();
  await expect(pt.getByTestId('result-card')).toBeVisible({ timeout: 30_000 });
  await expect(pt.getByTestId('result-card')).not.toContainText('Priya');

  // ---------------- Signed out by the caregiver
  await openMenu('Settings');
  await cg.getByRole('button', { name: 'Sign out all patient devices' }).click();
  await expect(cg.getByText('All patient devices were signed out.')).toBeVisible();

  // ---------------- Delete the account
  await cg.goto('/delete-account');
  await cg.getByLabel('Email').fill(email);
  await cg.getByLabel('Password').fill(PASSWORD);
  await cg.getByLabel(/I want to delete my account/).check();
  await cg.getByRole('button', { name: 'Delete my account' }).click();
  await expect(cg.getByText('Your account and its data have been deleted.')).toBeVisible();
  await cg.goto('/login');
  await cg.getByLabel('Email').fill(email);
  await cg.getByLabel('Password').fill(PASSWORD);
  await cg.getByRole('button', { name: 'Sign in' }).click();
  await expect(cg.getByText('Email or password is incorrect.')).toBeVisible();

  expect(problems, 'no crashes and no server errors on the way').toEqual([]);
  await care.close();
  await device.close();
});
