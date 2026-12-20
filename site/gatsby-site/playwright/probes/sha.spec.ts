import { expect } from '@playwright/test';
import { test } from '../utils';
import { buildCommit } from '../../plugins/build-version/commit';

test.describe('The Landing page', () => {

  test('Renders commit sha in the footer', async ({ page }) => {
  await page.goto('/');

    const shaElement = page.locator('[data-cy="commit-sha"]');

    await expect(shaElement).toBeVisible();

    // The same commit the build used: GATSBY_COMMIT_SHA, or the checkout's HEAD
    const expectedSha = buildCommit()!.substring(0, 7);
    const displayedSha = await shaElement.textContent();

    expect(displayedSha?.trim()).toBe(expectedSha);
  });
});
