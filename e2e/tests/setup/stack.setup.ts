import { test as setup, expect } from '@playwright/test';
import { URLS } from '../../stack';

// R4. The UI tests assume the synthetic seed (apps/admin/mock-backend/seed.js). A reused mock
// backend keeps whatever it already holds; the seeded courses must still be there.
setup('the e2e mock backend serves the seeded courses', async ({ request }) => {
  const res = await request.get(`${URLS.mock}/v1.1/course?hash=e2e`);
  expect(res.ok(), `mock backend at ${URLS.mock} answered ${res.status()}`).toBe(true);
  const names = ((await res.json()) as { name: string }[]).map((c) => c.name);
  expect(
    names,
    'seeded courses missing: was mock-backend/seed.js changed, or is another server on the e2e port?',
  ).toEqual(expect.arrayContaining(['GER2340', 'GER5006']));
});
