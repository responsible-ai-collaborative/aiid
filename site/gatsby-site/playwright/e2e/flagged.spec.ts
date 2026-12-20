import { expectPageToLoad, test } from '../utils';

test.describe('Incidents Summary', () => {
  const url = '/summaries/flagged';

  test('Successfully loads', async ({ page }) => {
    await expectPageToLoad(page, url, page.getByRole('heading', { level: 1, name: 'Flagged Incident List' }));
  });
});
