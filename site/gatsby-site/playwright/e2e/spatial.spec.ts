import { expect } from '@playwright/test';
import { test } from '../utils';

test.describe('Spatial view', () => {
  test('Should offer the classification axes from packed page data', async ({
    page,
    skipOnEmptyEnvironment,
  }) => {
    await page.goto('/summaries/spatial/');

    await expect(page.locator('[data-cy="tsne-visualization"]')).toBeVisible();

    // Only the fields the view can colour by, packed (SEE: src/utils/spatialAxes.js)
    const pageData = await (
      await page.request.get('/page-data/summaries/spatial/page-data.json')
    ).json();

    const { classifications } = pageData.result.pageContext;

    expect(Object.keys(classifications).sort()).toEqual(['fields', 'rows']);

    const options = await page.locator('[data-cy="color-axis-select"] option').allTextContents();

    for (const axis of options) {
      const [namespace, field] = axis.split('::');

      expect(classifications.fields[namespace]).toContain(field);
    }
  });
});
