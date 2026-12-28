import { expect } from '@playwright/test';
import { test } from '../utils';

test.describe('Taxonomies page', () => {
  test('Should chart each taxonomy from counts made at build time', async ({
    page,
    skipOnEmptyEnvironment,
  }) => {
    await page.goto('/taxonomies/');

    await expect(page.locator('.bb-chart-arcs').first()).toBeVisible();

    // The page gets the counts, not every classification
    const pageData = await (await page.request.get('/page-data/taxonomies/page-data.json')).json();

    expect(Object.keys(pageData.result.data).sort()).toEqual(['csetv1', 'gmf', 'mit']);
  });
});
