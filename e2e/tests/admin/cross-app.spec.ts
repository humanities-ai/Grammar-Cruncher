import { test, expect } from '@playwright/test';
import { URLS } from '../../stack';

// R7. Admin is the only writer; the student app reads the same backend. Unique per run, because
// a reused mock backend keeps earlier runs' courses (the form allows 12 characters).
const courseName = `E2E${Date.now().toString(36).slice(-6).toUpperCase()}`;

test('a course an instructor adds shows up in the student course picker', async ({ page }) => {
  await page.goto('/admin/courses/add');
  await page.getByLabel('Course Name:').fill(courseName);
  await page.getByRole('button', { name: 'Submit' }).click();
  // The form redirects back to the list once the POST and refetch are done.
  await expect(page).toHaveURL(/\/admin\/courses$/);

  await page.goto(`${URLS.student}/`);
  await page.getByLabel('Course:').fill(courseName);
  await expect(page.getByRole('option', { name: courseName })).toBeVisible();
});
