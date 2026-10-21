import { test, expect } from '@playwright/test';

// R5. Seed: course GER5006 (id 2) has section T700 (id 3), whose only assignment is 201.
const ASSIGNMENT_201 = 'Komplexe Sätze: Subjekt, Verb, Objekt & Adverbiale';

test('the course picker lists the seeded courses', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Select Course and Section - Grammar Cruncher');
  await page.getByLabel('Course:').click();
  await expect(page.getByRole('option', { name: 'GER2340' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'GER5006' })).toBeVisible();
});

test("picking a course and section lists that section's assignments", async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Course:').click();
  await page.getByRole('option', { name: 'GER5006' }).click();
  await page.getByLabel('Section:').click();
  await page.getByRole('option', { name: 'T700' }).click();
  await page.getByRole('link', { name: 'Next' }).click();

  await expect(page).toHaveURL(/\/assignments\?c=2&s=3$/);
  await expect(page.getByText(ASSIGNMENT_201)).toBeVisible();
});

test('a seeded assignment opens by deep link', async ({ page }) => {
  await page.goto('/assignment?c=2&s=3&a=201');
  // An invalid c/s/a combination redirects to "/", so staying here means it was accepted.
  await expect(page.getByRole('heading', { name: 'Directions:' })).toBeVisible();
  await expect(page).toHaveURL(/\/assignment\?c=2&s=3&a=201$/);
  await expect(page.getByText(/^Build a grammatically correct German sentence/)).toBeVisible();
});
