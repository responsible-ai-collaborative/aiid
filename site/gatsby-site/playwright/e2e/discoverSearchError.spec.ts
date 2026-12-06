import { expect, Route } from '@playwright/test';
import { mockAlgolia, test } from '../utils';

// A search that cannot reach Algolia (often the visitor's own network) is explained on the
// page with a way to try again, rather than thrown as an unhandled error with nothing on
// screen. SEE: src/components/discover/Hits.js, Sentry AIID-3Q
test.describe('Discover search errors', () => {
  test('Should explain a search that cannot reach Algolia, and search again on request', async ({
    page,
  }) => {
    const errors: string[] = [];

    page.on('pageerror', (error) => errors.push(error.message));

    const unreachable = (route: Route) => route.abort('internetdisconnected');

    await page.route('**/*.algolia.net/**', unreachable);
    await page.route('**/*.algolianet.com/**', unreachable);

    await page.goto('/apps/discover?hideDuplicates=1&is_incident_report=true');

    await expect(page.locator('[data-cy="search-error"]')).toBeVisible();

    expect(errors).toEqual([]);

    await page.unroute('**/*.algolia.net/**', unreachable);
    await page.unroute('**/*.algolianet.com/**', unreachable);

    await mockAlgolia(page);

    await page.locator('[data-cy="search-error"]').getByRole('button').click();

    await expect(page.locator('[data-cy="search-error"]')).not.toBeVisible();

    await expect(page.locator('[data-cy="hits-container"]')).toBeVisible();
  });
});
