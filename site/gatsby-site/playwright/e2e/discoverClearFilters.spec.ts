import { expect } from '@playwright/test';
import { test } from '../utils';
import { algoliaMock } from '../fixtures/algoliaMock';

// "Clear filters" switches Discover to the incidents view while the previous search's report
// hits are still on screen. A report outside any incident has no incident description, which
// used to crash the whole page. SEE: src/utils/discover.js, Sentry AIID-5J
test.describe('Discover clear filters', () => {
  for (const display of ['details', 'list']) {
    test(`Keeps the ${display} view on screen when clearing filters over reports outside any incident`, async ({
      page,
    }) => {
      const errors: string[] = [];

      page.on('pageerror', (error) => errors.push(error.message));

      const withoutIncidents = {
        ...algoliaMock,
        results: algoliaMock.results.map((result: any) => ({
          ...result,
          hits: (result.hits || []).map((hit: any) => {
            // eslint-disable-next-line no-unused-vars
            const { incident_title, incident_description, ...report } = hit;

            return report;
          }),
        })),
      };

      for (const host of ['**/*.algolia.net', '**/*.algolianet.com']) {
        await page.route(`${host}/1/indexes/*/queries*`, (route) =>
          route.fulfill({ status: 200, json: withoutIncidents })
        );
      }

      await page.goto(`/apps/discover?hideDuplicates=1&s=medical&display=${display}`);

      await expect(page.locator('[data-cy="hits-container"]')).toBeVisible();

      await page.locator('button.disabled\\:hidden').first().click();

      await expect(page).toHaveURL(/is_incident_report=true/);

      await expect(page.locator('[data-cy="hits-container"]')).toBeVisible();

      expect(errors).toEqual([]);
    });
  }
});
