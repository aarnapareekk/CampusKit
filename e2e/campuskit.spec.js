import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';

function student(name) {
  return { name, email: randomUUID() + '@example.edu', password: randomUUID() };
}

async function register(page, name) {
  // page.request and this browser tab share a session cookie.
  const response = await page.request.post('/api/register', { data: student(name) });
  await expect(response).toBeOK();
}

function pledge(page) {
  return page.getByRole('checkbox', { name: /leave an ID card at pickup/i });
}

test('the lender records the return and the borrower confirms receiving their ID card', async ({
  page: borrower,
  browser,
  baseURL,
}) => {
  const owner = await browser.newPage({ baseURL });
  try {
    await register(owner, 'Asha Rao');
    await register(borrower, 'Ishaan Shah');
    const title = 'Seminar projector ' + randomUUID().slice(0, 6);
    const listing = await owner.request.post('/api/items', {
      data: {
        title,
        category: 'Electronics',
        condition: 'Good',
        image: 'projector',
        location: 'Library lobby',
        description: 'Includes an HDMI cable and travel case.',
      },
    });
    await expect(listing).toBeOK();

    await borrower.goto('/');
    await borrower.getByRole('searchbox').fill(title);
    await borrower.getByText(title, { exact: true }).click();
    const today = new Date().toISOString().slice(0, 10);
    await expect(borrower.getByLabel('Pick up', { exact: true })).toHaveValue(today);
    await expect(borrower.getByLabel('Return', { exact: true })).toHaveValue(today);
    await pledge(borrower).check();
    await borrower.getByRole('button', { name: 'Reserve item' }).click();
    await expect(borrower.getByRole('heading', { name: 'Reservation confirmed' })).toBeVisible();
    await borrower.getByRole('button', { name: 'View my loans' }).click();
    await expect(borrower).toHaveURL(/#loans$/);
    await expect(borrower.getByText(title, { exact: true })).toBeVisible();

    await owner.goto('/#loans');
    await owner.getByRole('button', { name: /Lending/i }).click();
    await expect(owner.getByText(title, { exact: true })).toBeVisible();
    await owner.getByRole('button', { name: 'Mark collected' }).click();
    await owner.getByRole('button', { name: 'Go back' }).click();
    await expect(owner.getByText('Reserved', { exact: true })).toBeVisible();
    await owner.getByRole('button', { name: 'Mark collected' }).click();
    await owner.getByRole('button', { name: 'Confirm pickup' }).click();
    await owner.getByRole('button', { name: 'Mark returned' }).click();
    await owner.getByRole('button', { name: 'Confirm return' }).click();
    await expect(owner.getByText(title, { exact: true })).toHaveCount(0);
    await owner.getByRole('button', { name: 'History' }).click();
    await expect(owner.getByText('Returned', { exact: true })).toBeVisible();
    await expect(owner.getByRole('button', { name: /got my ID card back/i })).toHaveCount(0);

    await borrower.reload();
    await expect(borrower.getByText(title, { exact: true })).toBeVisible();
    await borrower.getByRole('button', { name: /got my ID card back/i }).click();
    await expect(borrower.getByText(title, { exact: true })).toHaveCount(0);
    await borrower.getByRole('button', { name: 'History' }).click();
    await expect(borrower.getByText('Returned', { exact: true })).toBeVisible();
  } finally {
    await owner.close();
  }
});

test('a lender uploads a photo, publishes a listing and removes it', async ({ page }) => {
  await register(page, 'Ali Khan');
  await page.goto('/');
  await page.getByRole('button', { name: 'List an item' }).click();
  const form = page.getByRole('dialog');
  await form.locator('input[type=file]').setInputFiles('public/campus.png');
  await expect(form.locator('img.photo')).toBeVisible();
  const name = 'Travel diary ' + randomUUID().slice(0, 6);
  await form.getByLabel('Item name').fill(name);
  await form.getByLabel('Category').selectOption('Study');
  await form.getByLabel('Pick-up location').fill('South library');
  await form.getByLabel('Description').fill('An illustrated travel diary with a hard cover.');
  await form.getByRole('button', { name: 'Publish listing' }).click();
  await page.getByText(name, { exact: true }).click();
  await form.getByRole('button', { name: 'Remove listing' }).click();
  await form.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await expect(page.getByText(name, { exact: true })).toHaveCount(0);
});

test('saved items persist across page reloads until removed', async ({ page }) => {
  await register(page, 'Arun Patel');
  await page.goto('/');
  const save = page.getByRole('button', { name: /^Save Acoustic Guitar/i });
  const unsave = page.getByRole('button', { name: /^Unsave Acoustic Guitar/i });
  await save.click();
  await expect(unsave).toBeVisible();
  await page.goto('/#saved');
  await page.reload();
  await expect(page.getByText(/Acoustic Guitar/i)).toBeVisible();
  await unsave.click();
  await expect(page.getByText(/Acoustic Guitar/i)).toHaveCount(0);
});

test('a late loan response cannot restore a signed-out account', async ({ page }) => {
  await register(page, 'Neha Roy');
  await page.goto('/#saved');
  await expect(page.getByRole('heading', { name: 'Saved items' })).toBeVisible();

  // Let MongoDB answer while signed in, but delay delivery until after logout.
  const fetched = Promise.withResolvers();
  const release = Promise.withResolvers();
  await page.route(
    '**/api/loans',
    async (route) => {
      const response = await route.fetch();
      fetched.resolve(response);
      await release.promise;
      await route.fulfill({ response });
    },
    { times: 1 },
  );

  await page.getByRole('link', { name: 'Explore' }).click();
  await expect(await fetched.promise).toBeOK();
  await page.getByLabel('Account', { exact: true }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await expect(signIn).toBeVisible();

  const delivered = page.waitForResponse('**/api/loans');
  release.resolve();
  await (await delivered).finished();
  // Exercise a protected action after React has processed the delayed read.
  await page.getByRole('button', { name: 'List an item' }).click();
  await expect(page.getByRole('dialog', { name: 'Sign in to CampusKit' })).toBeVisible();
});

test('a stale reservation can be recovered by choosing new dates, then cancelled', async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await browser.newPage({ baseURL });
  try {
    await page.goto('/');
    await page.getByText('Mirrorless Camera', { exact: true }).click();
    await page.getByRole('button', { name: 'Sign in to reserve' }).click();
    await page.getByRole('button', { name: 'Kabir' }).click();
    const reserve = page.getByRole('button', { name: 'Reserve item' });
    await pledge(page).check();
    await expect(reserve).toBeEnabled();

    // Another account takes today while Kabir is still choosing dates.
    await register(other, 'Dev Jain');
    const catalog = await (await other.request.get('/api/items')).json();
    const camera = catalog.items.find((item) => item.title === 'Mirrorless Camera');
    const day = (offset) => new Date(Date.now() + 86400000 * offset).toISOString().slice(0, 10);
    const booking = await other.request.post('/api/items/' + camera.id + '/bookings', {
      data: { start: day(0), end: day(0), idPledgeAccepted: true },
    });
    await expect(booking).toBeOK();
    await reserve.click();
    await expect(page.getByRole('alert')).toContainText('unavailable');
    await expect(reserve).toBeDisabled();
    await page.getByRole('button', { name: 'Use these dates' }).click();
    await expect(page.getByLabel('Pick up', { exact: true })).toHaveValue(day(1));
    await expect(page.getByRole('alert')).toHaveCount(0);
    await pledge(page).check();
    await reserve.click();
    await page.getByRole('button', { name: 'View my loans' }).click();
    await page.getByRole('button', { name: 'Cancel reservation' }).click();
    await page.getByRole('button', { name: 'Confirm cancel' }).click();
    await expect(page.getByText('No active loans')).toBeVisible();
    await page.getByRole('button', { name: 'History' }).click();
    await expect(page.getByText('Cancelled', { exact: true })).toBeVisible();
  } finally {
    await other.close();
  }
});

test('mobile visitors can filter by category and create an account', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Music', exact: true }).click();
  await expect(page.getByText(/Acoustic Guitar/i)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole('button', { name: 'Sign in' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByText('Create account', { exact: true }).click();
  const user = student('Mira Das');
  await modal.getByLabel('Full name').fill(user.name);
  await modal.getByLabel('Email').fill(user.email);
  await modal.getByLabel('Password').fill(user.password);
  await modal.getByRole('button', { name: 'Create account' }).click();
  await expect(modal).toBeHidden();
  const session = await page.request.get('/api/session');
  expect((await session.json()).user.email).toBe(user.email);
});

test('on mobile a borrower can accept the next full two-day slot before reserving', async ({
  page: borrower,
  browser,
  baseURL,
}) => {
  await borrower.setViewportSize({ width: 390, height: 844 });
  const owner = await browser.newPage({ baseURL });
  const other = await browser.newPage({ baseURL });
  try {
    await register(owner, 'Ravi Mehta');
    await register(other, 'Tara Roy');
    await register(borrower, 'Vina Joshi');
    const title = 'Trekking tent ' + randomUUID().slice(0, 6);
    const listing = await owner.request.post('/api/items', {
      data: {
        title,
        category: 'Outdoors',
        condition: 'Good',
        image: 'tent',
        location: 'Sports hall',
        description: 'Two-person tent with poles and rain cover.',
      },
    });
    await expect(listing).toBeOK();
    const { item } = await listing.json();
    const now = Date.now();
    const day = (offset) => new Date(now + offset * 86_400_000).toISOString().slice(0, 10);
    // Tomorrow is free for a single day. A two-day trip must skip both bookings.
    for (const date of [day(0), day(2)]) {
      const booked = await other.request.post('/api/items/' + item.id + '/bookings', {
        data: { start: date, end: date, idPledgeAccepted: true },
      });
      await expect(booked).toBeOK();
    }

    await borrower.goto('/');
    await borrower.getByRole('searchbox').fill(title);
    await borrower.getByText(title, { exact: true }).click();
    const dialog = borrower.getByRole('dialog');
    const pickup = dialog.getByLabel('Pick up', { exact: true });
    const dropoff = dialog.getByLabel('Return', { exact: true });
    const reserve = dialog.getByRole('button', { name: 'Reserve item' });
    await expect(pickup).toHaveValue(day(0));
    await dropoff.fill(day(1));
    await expect(reserve).toBeDisabled();
    const label = (offset) =>
      new Date(day(offset)).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        timeZone: 'UTC',
      });
    await expect(dialog).toContainText(label(3) + ' – ' + label(4));
    await dialog.getByRole('button', { name: 'Use these dates' }).click();
    await expect(pickup).toHaveValue(day(3));
    await expect(dropoff).toHaveValue(day(4));
    await expect(reserve).toBeDisabled();
    await pledge(borrower).check();
    await expect(reserve).toBeEnabled();

    // Accepting a suggestion must leave the final booking decision to the borrower.
    const myLoans = async () => {
      const response = await borrower.request.get('/api/loans');
      await expect(response).toBeOK();
      return (await response.json()).loans;
    };
    expect(await myLoans()).toEqual([]);
    await reserve.click();
    await expect(dialog.getByRole('heading', { name: 'Reservation confirmed' })).toBeVisible();
    expect(await myLoans()).toMatchObject([
      { itemId: item.id, start: day(3), end: day(4), status: 'reserved' },
    ]);
  } finally {
    await Promise.all([owner.close(), other.close()]);
  }
});

test('mobile borrowers agree to leave a card in person and can cancel before pickup', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const title = 'Campus Bicycle';
  await page.getByText(title, { exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(/ID card/i);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: /sign in to reserve/i }).click();
  await dialog.getByRole('button', { name: /Maya/i }).click();

  const reserve = dialog.getByRole('button', { name: /reserve item/i });
  await expect(pledge(page)).not.toBeChecked();
  await expect(reserve).toBeDisabled();
  await expect(
    dialog.locator('input:not([type=date]):not([type=checkbox]), textarea, select'),
  ).toHaveCount(0);
  await pledge(page).check();
  await expect(reserve).toBeEnabled();
  await pledge(page).uncheck();
  await expect(reserve).toBeDisabled();
  await pledge(page).check();

  // Only the dates and the agreement should be sent. No details from the card.
  const today = new Date().toISOString().slice(0, 10);
  const request = page.waitForRequest('**/api/items/*/bookings');
  await reserve.click();
  expect((await request).postDataJSON()).toEqual({
    start: today,
    end: today,
    idPledgeAccepted: true,
  });
  await dialog.getByRole('button', { name: /view my loans/i }).click();

  const row = page.getByRole('article').filter({ has: page.getByText(title, { exact: true }) });
  await row.getByRole('button', { name: /cancel reservation/i }).click();
  await row.getByRole('button', { name: /confirm cancel/i }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole('button', { name: /history/i }).click();
  await expect(row).toContainText(/cancelled/i);
  await expect(row.getByRole('button', { name: /got my ID card back/i })).toHaveCount(0);
});
