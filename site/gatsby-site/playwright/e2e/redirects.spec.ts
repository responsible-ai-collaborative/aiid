import { expect } from '@playwright/test';
import { test } from '../utils';

test.describe('Redirects', () => {
  test('Should send the risk checklists address to the GMF taxonomy', async ({ page }) => {
    await page.goto('/apps/checklists/?id=aChecklist');

    await expect(page).toHaveURL(/\/taxonomies\/gmf\/(\?.*)?$/);
  });

  test('Should send the risk checklists address to the GMF taxonomy in other languages', async ({
    page,
    skipIfLanguageUnavailable,
  }) => {
    await skipIfLanguageUnavailable('es');

    await page.goto('/es/apps/checklists');

    await expect(page).toHaveURL(/\/es\/taxonomies\/gmf\/(\?.*)?$/);
  });
});
