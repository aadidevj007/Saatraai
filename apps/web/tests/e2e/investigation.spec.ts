import { expect, test, type Page, type Route } from '@playwright/test';

const user = {
  id: '92ddc290-8e5f-4edc-b945-1e77704e809d',
  email: 'researcher@example.test',
  display_name: 'Researcher',
};
const investigationId = '51dff2a3-b95a-48b1-b4bd-7a5f962e3be7';

function investigation(configuration: Record<string, unknown> | null = null) {
  return {
    id: investigationId,
    project_id: '4976a1aa-ef25-48c9-9f10-d14c791efb9b',
    title: 'Where did the shoreline change?',
    status: 'planned',
    configuration,
    created_at: '2026-10-23T00:00:00Z',
    updated_at: '2026-10-23T00:00:00Z',
  };
}

async function mockBasemap(page: Page) {
  await page.route('https://server.arcgisonline.com/**', async (route) => {
    if (route.request().resourceType() === 'image') return route.abort();
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        version: 8,
        sources: {},
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#e9dfd5' } }],
      }),
    });
  });
  await page.route('https://basemaps.cartocdn.com/**', (route) => route.abort());
  await page.route('https://a.tile.opentopomap.org/**', (route) => route.abort());
}

async function authenticateInBrowser(page: Page) {
  await page.addInitScript(({ sessionKey }) => {
    localStorage.setItem(sessionKey, JSON.stringify({
      access_token: 'test-access-token',
      refresh_token: 'test-refresh-token',
      expires_at: Date.now() + 60_000,
    }));
    localStorage.setItem('saatraai.profile.is-new', '1');
  }, { sessionKey: 'saatraai.session' });
}

async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
}

test.beforeEach(async ({ page }) => {
  await authenticateInBrowser(page);
  await mockBasemap(page);
  await page.route('http://127.0.0.1:8000/health', (route) =>
    fulfillJson(route, { status: 'ok', service: 'saatraai-api', version: '0.1.0' }),
  );
  await page.route('http://127.0.0.1:8000/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/v1/users/me') return fulfillJson(route, user);
    if (url.pathname === '/api/v1/status') return fulfillJson(route, { services: [], checked_at: '2026-10-23T00:00:00Z' });
    if (url.pathname === '/api/v1/projects') return fulfillJson(route, { items: [], page: 1, page_size: 100, total: 0 });
    return fulfillJson(route, {
      error: { code: 'unexpected_test_request', message: `Unhandled ${route.request().method()} ${url.pathname}`, details: null },
    }, 500);
  });
});

test('creates an investigation from a corpus and opens its workspace', async ({ page }) => {
  let submittedCorpus = '';
  await page.route('http://127.0.0.1:8000/api/v1/investigations/auto', async (route) => {
    const body = route.request().postDataJSON() as { corpus: string };
    submittedCorpus = body.corpus;
    return fulfillJson(route, {
      investigation: investigation({ question: body.corpus }),
      extraction: {
        extractor: 'deterministic-corpus-ie',
        locations: [],
        timestamps: [],
        entities: [],
        hypotheses_created: 0,
        evidence_created: 0,
        conclusion_created: false,
      },
    }, 201);
  });

  await page.goto('/investigations/new');
  const corpus = page.getByRole('textbox', { name: 'Input text corpus / report / question' });
  await expect(corpus).toBeVisible();
  await corpus.fill('Where did the shoreline change?');
  await page.getByRole('button', { name: 'Start AI investigation' }).click();

  await expect(page).toHaveURL(new RegExp(`/investigations/${investigationId}`));
  expect(submittedCorpus).toBe('Where did the shoreline change?');
});

test('shows an API error when autonomous investigation creation fails', async ({ page }) => {
  await page.route('http://127.0.0.1:8000/api/v1/investigations/auto', (route) => fulfillJson(route, {
    error: { code: 'http_503', message: 'Investigation service unavailable', details: null },
  }, 503));

  await page.goto('/investigations/new');
  await page.getByRole('textbox', { name: 'Input text corpus / report / question' }).fill('Check an API outage');
  await page.getByRole('button', { name: 'Start AI investigation' }).click();
  await expect(page.getByText('Investigation service unavailable')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Start AI investigation' })).toBeEnabled();
});

test('mobile workspace drawer traps focus and restores it when dismissed', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/investigations/new');

  const trigger = page.getByRole('button', { name: 'Open navigation' });
  const sidebar = page.locator('#app-sidebar');
  await trigger.click();
  await expect(sidebar).toHaveClass(/translate-x-0/);

  const brandLink = page.getByRole('link', { name: 'SAATRAAI overview' });
  await expect(brandLink).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeFocused();
  await page.keyboard.press('Escape');

  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(trigger).toBeFocused();
  await expect(sidebar).toHaveClass(/-translate-x-full/);
});
