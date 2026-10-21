import { test, expect } from '@playwright/test';

// R6. Everything in admin is under /admin; "/" is NotFound.
test('the dashboard loads', async ({ page }) => {
  await page.goto('/admin');
  await expect(page).toHaveTitle('Dashboard - Grammar Cruncher');
});

test('Course Management lists the seeded courses', async ({ page }) => {
  await page.goto('/admin/courses');
  await expect(page).toHaveTitle('Course Management - Grammar Cruncher');
  await page.getByLabel('Select Course:').click();
  await expect(page.getByRole('option', { name: 'GER2340' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'GER5006' })).toBeVisible();
});
