import { expect } from '@playwright/test';
import { test } from '../utils';

test.describe('Page titles', () => {
  test('Should title pages in their own language', async ({ page, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('es');

    await page.goto('/es/');

    await expect(page).toHaveTitle(/^Bienvenido/);

    await page.goto('/es/cite/1/');

    await expect(page).toHaveTitle(/^Incidente 1: /);
  });
});
