import { expect, test } from '@playwright/test';

function appUrl(path: string, baseURL: string | undefined): string {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  return new URL(path, baseURL).toString();
}

test('Earth data proxies reject malformed inputs before contacting providers', async ({ page, baseURL }) => {
  const invalidStac = await page.request.post(appUrl('/api/earth/stac', baseURL), {
    data: { bbox: [10, 20, 10, 30], start: '2024-01-01', end: '2024-02-01' },
  });
  expect(invalidStac.status()).toBe(400);

  const invalidDate = await page.request.post(appUrl('/api/earth/stac', baseURL), {
    data: { bbox: [10, 20, 11, 30], start: '2024-02-30', end: '2024-03-01' },
  });
  expect(invalidDate.status()).toBe(400);

  const missingLatitude = await page.request.get(
    appUrl('/api/earth/climate?lng=10&start=2024-01-01&end=2024-01-31', baseURL),
  );
  expect(missingLatitude.status()).toBe(400);

  const reversedNewsDates = await page.request.get(
    appUrl('/api/earth/news?q=flooding&start=2024-02-01&end=2024-01-01', baseURL),
  );
  expect(reversedNewsDates.status()).toBe(400);
});
