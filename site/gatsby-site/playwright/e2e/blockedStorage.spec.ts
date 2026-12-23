import { expect, Page } from '@playwright/test';
import { test } from '../utils';

// Reading `window.localStorage` throws a SecurityError when a visitor blocks site data.
// The sidebar read it unguarded while rendering, which blanked every page for them.
// SEE: src/utils/storage.js, Sentry AIID-3R
const blockStorage = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException(
          "Failed to read the 'localStorage' property from 'Window': Access is denied for this document.",
          'SecurityError'
        );
      },
    });
  });

const collectStorageErrors = (page: Page) => {
  const errors: string[] = [];

  page.on('pageerror', (error) => {
    if (/localStorage|SecurityError/.test(error.message)) errors.push(error.message);
  });

  return errors;
};

test.describe('Blocked site storage', () => {
  test('Should still render an incident page with its sidebar', async ({ page }) => {
    const errors = collectStorageErrors(page);

    await blockStorage(page);

    await page.goto('/cite/1/');

    await expect(page.getByTestId('incident-title')).toBeVisible();

    // The mobile menu holds a second copy of the tree.
    await expect(page.getByTestId('sidebar-desktop').getByTestId('sidebar-tree')).toBeVisible();

    expect(errors).toEqual([]);
  });

  test('Should still render the submission form', async ({ page, login }) => {
    await login();

    const errors = collectStorageErrors(page);

    await blockStorage(page);

    await page.goto('/apps/submit/');

    await expect(page.locator('[data-cy="submit-form-title"]')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
