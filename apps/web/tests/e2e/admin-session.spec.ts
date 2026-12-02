import { createHmac } from 'node:crypto';
import { expect, test } from '@playwright/test';

import { isAdminSecretConfigured, signAdminToken, verifyAdminToken } from '../../src/lib/auth/admin-session';

function tokenFor(payload: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(`${payload}:${signature}`).toString('base64url');
}

test('admin sessions require a configured secret and a current valid signature', () => {
  const secret = 'unit-test-secret-with-enough-length-to-pass-minimum-requirement';
  const valid = signAdminToken('owner', secret);

  expect(verifyAdminToken(valid, secret)).toBe(true);
  expect(isAdminSecretConfigured(secret)).toBe(true);
  expect(isAdminSecretConfigured('short-secret')).toBe(false);
  expect(isAdminSecretConfigured('generate-a-long-random-hex-string')).toBe(false);
  expect(verifyAdminToken(valid, undefined)).toBe(false);
  expect(verifyAdminToken(valid, '')).toBe(false);
  expect(verifyAdminToken(valid, 'changeme-set-ADMIN_SECRET-in-env')).toBe(false);
});

test('admin sessions reject expired and future-issued timestamps', () => {
  const secret = 'unit-test-secret-with-enough-length-to-pass-minimum-requirement';
  const now = Date.now();
  const expired = tokenFor(`owner:${now - 24 * 60 * 60 * 1000}`, secret);
  const future = tokenFor(`owner:${now + 60_000}`, secret);

  expect(verifyAdminToken(expired, secret)).toBe(false);
  expect(verifyAdminToken(future, secret)).toBe(false);
});

test('admin routes redirect requests carrying a token signed with the old public fallback', async ({ page, baseURL }) => {
  if (!baseURL) throw new Error('Playwright baseURL is required');
  const fallback = 'changeme-set-ADMIN_SECRET-in-env';
  const forged = tokenFor(`owner:${Date.now()}`, fallback);
  await page.context().addCookies([{ name: 'saatraai_admin_session', value: forged, url: baseURL }]);

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/login$/);
});
