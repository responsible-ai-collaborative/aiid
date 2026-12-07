import { expect } from '@playwright/test';
import { test } from '../utils';

test.describe('About the AI Incident Review', () => {
  test('Should explain the journal from its page', async ({ page }) => {
    await page.goto('/journal/');

    // The page is about the journal, not one of its articles
    await expect(page.locator('.tw-post-listing')).not.toContainText(
      'About the AI Incident Review'
    );

    await page.getByTestId('journal-about-link').click();

    await expect(page).toHaveURL(/\/journal\/about\/$/);
    await expect(page.locator('h1')).toHaveText('About the AI Incident Review');

    for (const heading of [
      'Article Numbers',
      'Article Types',
      'Editors',
      'Review',
      'Corrections and Retractions',
      'License',
    ]) {
      await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    }
  });
});
