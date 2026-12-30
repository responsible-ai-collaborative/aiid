import { format, fromUnixTime } from 'date-fns';
import { expectPageToLoad, test, query } from '../../utils';
import { expect } from '@playwright/test';
import { init } from '../../memory-mongo';
const { gql } = require('@apollo/client');

test.describe('Incidents', () => {

  // The page reads through the API, which requires a login (SEE:
  // server/apiAccess.ts); the logged-out notice is covered by
  // e2e/apiAccess.spec.ts, so every test here starts from a session.
  test.beforeEach(async ({ login }) => {
    await login();
  });
  const url = '/incidents/history/?incident_id=1';
  const urlNoHistory = '/incidents/history/?incident_id=2';

  test('Successfully loads', async ({ page }) => {
    await expectPageToLoad(page, url, page.locator('[data-cy="history-table"]'));
  });

  test('Should display the Version History table data', async ({ page }) => {

    await init();

    const { data: { history_incidents } } = await query({
      query: gql`
        query {
          history_incidents {
            incident_id
            date_modified
            modifiedBy
          }
        }
      `
    });

    await page.goto(url);

    await page.locator('h2').getByText('Version History').waitFor();

    await page.locator('[data-cy="history-table"]').waitFor();

    const rows = await page.locator('[data-cy="history-row"]').elementHandles();
    expect(rows.length).toBe(4);

    for (let [index, history] of history_incidents.entries()) {
      const row = rows[index];
      await row.evaluate((node, date_modified) => node.textContent.includes(`${new Date(date_modified).toISOString().slice(0, 16).replace('T', ' ')}`), history.date_modified);
      await row.evaluate((node, history) => node.textContent.includes(`Modified by: ${history.modifiedBy === '1' ? 'John Doe' : 'Test User'}`), history);
    }

    const lastRowIndex = history_incidents.length - 1;

    const lastRow = rows[lastRowIndex];
    await lastRow.evaluate((node) => node.textContent.includes('Initial version'));
  });

  test('Should show when the incident ID was created with the initial version', async ({ page }) => {

    // SEE: #4049
    await init();

    await page.goto(url);

    const lastRow = page.locator('[data-cy="history-row"]').last();

    await expect(lastRow).toContainText('Initial version');

    await expect(lastRow.locator('[data-cy="incident-created"]')).toHaveText('Incident ID created: 2020-01-01');

    await expect(page.locator('[data-cy="incident-created"]')).toHaveCount(1);
  });

  test('Should not display the Version History table data if no data is present', async ({ page }) => {
    await page.goto(urlNoHistory);

    await page.locator('h2').getByText('Version History').waitFor({ state: 'hidden' });
    await page.locator('[data-cy="history-table"]').waitFor({ state: 'hidden' });
    await page.getByText('There are no version history records for this Incident').waitFor();
  });

  test('Should display an error message if no Incident ID is provided', async ({ page }) => {
    await page.goto('/incidents/history?incident_id=');
    await page.getByText('Invalid Incident ID').waitFor();
  });

  test('Should display an error message if an invalid Incident ID is provided', async ({ page }) => {
    await page.goto('/incidents/history?incident_id=xxx');
    await page.getByText('Invalid Incident ID').waitFor();
  });

  test('Should go back to the Incident', async ({ page }) => {
    await page.goto(url);
    await page.getByText('Back to Incident 1').click();
    await page.waitForURL('/cite/1/');
  });

  test('Should not be able to restore a version if the user does not have the right permissions', async ({ page, login }) => {
    // A logged-in account without the editor role: a logged-out visitor is
    // shown the login notice instead of the history. SEE: server/apiAccess.ts
    await login({ customData: { roles: ['subscriber'] } });

    await page.goto(url);
    await page.getByText('Restore Version').waitFor({ state: 'hidden' });

    // Restores the seeded roles for the tests that follow.
    await init();
  });

  test('Should restore an Incident previous version', async ({ page, login }) => {

    await init();

    const { data: { history_incidents } } = await query({
      query: gql`
        query {
          history_incidents {
            title
            description
            reports
            incident_id
            date_modified
            modifiedBy
            editors
          }
        }
      `
    });

    await login();

    await page.goto(url);

    await expect(page.locator('h2').getByText('Version History')).toBeVisible();

    await expect(page.locator('[data-cy="history-row"]')).toHaveCount(4);


    page.once('dialog', async dialog => {
      await dialog.accept();
    });

    await page.locator('[data-cy="history-row"] [data-cy="restore-button"]').last().click();


    await expect(page.getByTestId("restoring-message")).toBeVisible();

    await expect(page.getByText('Incident version restored successfully.')).toBeVisible();

    await expect(page.locator('[data-cy="restoring-message"]')).not.toBeVisible();

    const { data: { incident } } = await query({
      query: gql`
        query {
          incident(filter: {incident_id: { EQ: 1 }}) {
            title
            description
            reports {
              report_number
            }
            date
            editor_notes
            date_modified
            editors {
              userId
            }
          }
        }
      `
    });

    const restoredIncident = history_incidents[0];

    expect(incident.title).toBe(restoredIncident.title);
    expect(incident.description).toBe(restoredIncident.description);
    expect(incident.reports.length).toBe(restoredIncident.reports.length);
  });

  test('Should display the Version History details modal', async ({ page }) => {

    await init();

    const { data: { history_incidents } } = await query({
      query: gql`
        query {
          history_incidents(sort: {date_modified: DESC}) {
            title
            incident_id
            date_modified
            modifiedBy
            description
            reports
            date
          }
        }
      `
    });

    await page.goto(url);

    await page.locator('[data-cy="history-row"]').first().waitFor();

    const rows = await page.locator('[data-cy="history-row"]');

    await rows.nth(0).locator('[data-cy="view-full-version-button"]').click();

    const modal = page.locator('[data-cy="version-view-modal"]');
    await modal.waitFor();

    const version1 = history_incidents[0];
    await modal.getByText('View Version details').waitFor();
    await modal.getByTestId('incident-title').getByText(version1.title).waitFor();
    await modal.getByText('Modified by: Test User').waitFor();
    await modal.getByText(`Modified on: ${format(new Date(version1.date_modified), 'yyyy-MM-dd hh:mm a')}`).waitFor();
    await modal.locator('[data-testid="incident-description-section"]').getByText(`${version1.description}`).waitFor();
    if (version1.editor_notes) {
      await modal.getByText(`Editor Notes: ${version1.editor_notes}`).waitFor();
    }
    await modal.locator('[data-cy="alleged-entities"]').getByText('Alleged: Entity 2 developed an AI system deployed by Entity 1, which harmed Entity 3.').waitFor();
    await modal.locator('[data-cy="citation"]').getByTestId('Incident ID').getByText(`${version1.incident_id}`).waitFor();
    await modal.locator('[data-cy="citation"]').getByTestId('Report Count').getByText(`${version1.reports.length}`, { exact: true }).waitFor();
    await modal.locator('[data-cy="citation"]').getByTestId('Incident Date').getByText(`${version1.date}`).waitFor();
    await modal.locator('[data-cy="citation"]').getByTestId('Editors').getByText('Test User, John Doe').waitFor();
    await modal.locator('button').getByText('Close').click();
    await modal.waitFor({ state: 'hidden' });
  });
});