import { expect } from '@playwright/test';
import { test } from '../utils';
import { algoliaMock } from '../fixtures/algoliaMock';

// InstantSearch puts the router's createURL on its pagination links. Those links have to
// resolve to the Discover page itself, or opening one in a new tab (or a crawler following
// it) lands on a 404. SEE: src/components/discover/Discover.js, Sentry AIID-3E
test.describe('Discover links', () => {
  test('Pagination links point at the Discover page', async ({ page }) => {
    const threePages = {
      ...algoliaMock,
      results: algoliaMock.results.map((result: any) => ({ ...result, nbHits: 84, nbPages: 3 })),
    };

    for (const host of ['**/*.algolia.net', '**/*.algolianet.com']) {
      await page.route(`${host}/1/indexes/*/queries*`, (route) =>
        route.fulfill({ status: 200, json: threePages })
      );
    }

    await page.goto('/apps/discover?hideDuplicates=1&is_incident_report=true');

    const pageTwo = page.locator('.tw-ais-pagination a', { hasText: /^2$/ });

    await expect(pageTwo).toBeVisible();

    const href = await pageTwo.getAttribute('href');

    expect(href).toMatch(/^\?.*page=2/);

    const resolved = new URL(href ?? '', page.url());

    expect(resolved.pathname).toMatch(/\/apps\/discover\/?$/);

    await page.goto(resolved.toString());

    await expect(page.locator('[data-cy="hits-container"]')).toBeVisible();
  });
});
