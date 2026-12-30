import { expect } from '@playwright/test';
import { test } from '../../utils';
import { execute, init } from '../../memory-mongo';

/** The editor console. SEE: src/pages/apps/editor.js, server/fields/editorConsole.ts */

test.describe('Editor console', () => {

    const url = '/apps/editor';

    const editor = { customData: { roles: ['incident_editor'], first_name: 'Test', last_name: 'Editor' } };

    // The console's own collections aren't part of the default seed, so each test starts them empty.
    const reset = () => init({
        history: { incident_operations: [], audit_log: [] },
        customData: { submitter_marks: [], duplicate_dismissals: [], notifications: [] },
    }, { drop: true });

    test('Successfully loads', async ({ page }) => {

        await page.goto(url);

        await expect(page).toHaveURL(`${url}/`);
    });

    test('Turns away users who are not editors', async ({ page, login }) => {

        await login({ customData: { roles: ['subscriber'] } });

        await page.goto(url);

        await expect(page.locator('[data-cy="editor-not-allowed"]')).toBeVisible();

        await expect(page.locator('[data-cy="editor-console"]')).toHaveCount(0);
    });

    test('Shows every panel to an editor', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(url);

        // The review inbox opens first
        await expect(page.locator('[data-cy="panel-inbox"]')).toBeVisible();

        await expect(page.locator('[data-cy="editor-loading"]')).toHaveCount(0, { timeout: 30000 });

        await expect(page.locator('[data-cy="editor-error"]')).toHaveCount(0);

        const panels = [
            ['incomplete-incidents', 'panel-incomplete-incidents'],
            ['incomplete-reports', 'panel-incomplete-reports'],
            ['flagged', 'panel-flagged'],
            ['generative-covers', 'panel-generative-covers'],
            ['integrity', 'panel-integrity'],
            ['duplicates', 'panel-duplicates'],
            ['merge-split', 'panel-merge-split'],
            ['change-log', 'panel-change-log'],
            ['activity', 'panel-activity'],
            ['most-edited', 'panel-most-edited'],
            ['submitters', 'panel-submitters'],
            ['translations', 'panel-translations'],
            ['whats-live', 'panel-whats-live'],
        ];

        for (const [tab, panel] of panels) {

            await page.locator(`[data-cy="editor-tab-${tab}"]`).click();

            await expect(page.locator(`[data-cy="${panel}"]`)).toBeVisible();

            await expect(page.locator('[data-cy="editor-loading"]')).toHaveCount(0, { timeout: 30000 });

            await expect(page.locator('[data-cy="editor-error"]')).toHaveCount(0);
        }

        // The open panel is kept in the address.
        await expect(page).toHaveURL(/panel=whats-live/);

        await page.reload();

        await expect(page.locator('[data-cy="panel-whats-live"]')).toBeVisible();
    });

    test('Filters incomplete incidents by gap', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=incomplete-incidents`);

        await page.locator('[data-cy="gap-single_report"]').click();

        const rows = page.locator('[data-cy="incomplete-incidents-row"]');

        await expect(rows.first()).toBeVisible();

        for (const row of await rows.all()) {

            await expect(row).toContainText('One report');
        }
    });

    test('Repairs integrity problems', async ({ page, login }) => {

        await reset();

        await login(editor);

        // Report 999 doesn't exist.
        await execute(async (client) => {
            await client.db('aiidprod').collection('incidents').updateOne({ incident_id: 3 }, { $push: { reports: 999 } } as any);
        });

        await page.goto(`${url}?panel=integrity`);

        const check = page.locator('[data-cy="integrity-missing_report"]');

        await expect(check.locator('[data-cy="integrity-count"]')).toHaveText('1');

        page.once('dialog', (dialog) => dialog.accept());

        await check.locator('[data-cy="repair-all"]').click();

        await expect(check.locator('[data-cy="integrity-count"]')).toHaveText('0');
    });

    test('Merges two incidents and undoes the merge', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=merge-split`);

        await page.locator('[data-cy="merge-duplicate"]').fill('2');

        await page.locator('[data-cy="merge-target"]').fill('1');

        await page.locator('[data-cy="merge-preview-button"]').click();

        await expect(page.locator('[data-cy="merge-preview"]')).toContainText('#2');

        // The preview shown is of these incidents: nothing new to preview until they change.
        await expect(page.locator('[data-cy="merge-preview-button"]')).toBeDisabled();

        await page.locator('[data-cy="merge-target"]').fill('3');

        await expect(page.locator('[data-cy="merge-preview-button"]')).toBeEnabled();

        await page.locator('[data-cy="merge-target"]').fill('1');

        await expect(page.locator('[data-cy="merge-preview-button"]')).toBeDisabled();

        page.once('dialog', (dialog) => dialog.accept());

        await page.locator('[data-cy="merge-button"]').click();

        const operation = page.locator('[data-cy="operations-row"]').first();

        await expect(operation).toContainText('Test Editor');

        page.once('dialog', (dialog) => dialog.accept());

        await operation.locator('[data-cy="undo-operation"]').click();

        await expect(operation).toContainText('Already undone');
    });

    test('Sorts a table by a column', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=incomplete-reports`);

        const table = page.locator('[data-cy="incomplete-reports"]');

        const numbers = async () => (await table.locator('tbody tr td:first-child').allInnerTexts()).map((text) => parseInt(text.replace(/\D/g, '')));

        await expect(table.locator('tbody tr').first()).toBeVisible();

        await table.locator('[data-cy="sort-report_number"]').click();

        await expect(table.locator('[data-cy="sort-report_number"]')).toContainText('▲');

        const ascending = await numbers();

        expect(ascending).toEqual([...ascending].sort((a, b) => a - b));

        await table.locator('[data-cy="sort-report_number"]').click();

        await expect(table.locator('[data-cy="sort-report_number"]')).toContainText('▼');

        const descending = await numbers();

        expect(descending).toEqual([...descending].sort((a, b) => b - a));
    });

    test('Clears the flag on a flagged report', async ({ page, login }) => {

        await reset();

        await login(editor);

        await execute(async (client) => {
            await client.db('aiidprod').collection('reports').updateOne({ report_number: 3 }, { $set: { flag: true } });
        });

        await page.goto(`${url}?panel=flagged`);

        const row = page.locator('[data-cy="flagged-reports-table-row"]');

        await expect(row).toHaveCount(1);

        await expect(row).toContainText('#3');

        await row.locator('[data-cy="clear-report-flag"]').click();

        await expect(page.locator('[data-cy="flagged-reports"]')).toContainText('No flagged reports.');
    });

    test('Moves through the review inbox from the keyboard', async ({ page, login }) => {

        await reset();

        await login(editor);

        await execute(async (client) => {
            await client.db('aiidprod').collection('reports').updateOne({ report_number: 3 }, { $set: { flag: true, date_modified: new Date('2020-01-01') } });
        });

        await page.goto(`${url}?panel=inbox`);

        await expect(page.locator('[data-cy="inbox-kind-flagged_report"]')).toHaveText(/\(1\)/);

        await page.locator('[data-cy="inbox-kind-flagged_report"]').click();

        await expect(page.locator('[data-cy="inbox-item"]')).toHaveCount(1);

        await expect(page.locator('[data-cy="inbox-detail"]')).toContainText('Flagged report');

        await expect(page.locator('[data-cy="inbox-open"]')).toHaveAttribute('href', /\/apps\/editor\/?\?panel=flagged/);

        // With every kind shown, the keys move the selection and the detail follows it
        await page.locator('[data-cy="inbox-kind-all"]').click();

        const items = page.locator('[data-cy="inbox-item"]');

        expect(await items.count()).toBeGreaterThan(1);

        await page.locator('[data-cy="inbox-list"]').focus();

        await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');

        await page.keyboard.press('ArrowDown');

        await expect(items.nth(1)).toHaveAttribute('aria-selected', 'true');

        await page.keyboard.press('k');

        await expect(items.nth(0)).toHaveAttribute('aria-selected', 'true');

        const title = await items.nth(0).locator('.line-clamp-2').innerText();

        await expect(page.locator('[data-cy="inbox-detail"] h3')).toHaveText(title);
    });

    test('Shows who changed a record, and how, in the change log', async ({ page, login }) => {

        await reset();

        await login(editor);

        await execute(async (client) => {
            await client.db('aiidprod').collection('reports').updateOne({ report_number: 3 }, { $set: { flag: true } });
        });

        await page.goto(`${url}?panel=flagged`);

        await page.locator('[data-cy="clear-report-flag"]').click();

        await expect(page.locator('[data-cy="flagged-reports"]')).toContainText('No flagged reports.');

        await page.locator('[data-cy="editor-tab-change-log"]').click();

        const row = page.locator('[data-cy="audit-table-row"]').filter({ hasText: 'editorClearReportFlag' });

        await expect(row).toHaveCount(1);

        await expect(row).toContainText('Test Editor');

        await expect(row).toContainText('aiidprod.reports');

        await row.locator('[data-cy="audit-changes"] summary').click();

        const change = row.locator('[data-cy="audit-change"]').filter({ hasText: /^flag/ });

        await expect(change).toContainText('true');

        await expect(change).toContainText('false');

        // Filtering by the record shows its changes only
        await row.locator('[data-cy="audit-record-filter"]').click();

        await expect(page.locator('[data-cy="audit-id"]')).toHaveValue('3');

        await expect(page.locator('[data-cy="audit-table-row"]')).toHaveCount(1);
    });

    test('Shows translation status and queues records to be translated again', async ({ page, login }) => {

        await reset();

        await login(editor);

        await execute(async (client) => {
            await client.db('translations').collection('runs').deleteMany({});
            await client.db('translations').collection('runs').insertOne({
                kind: 'reports', started_at: new Date(), finished_at: new Date(), dry_run: true, max_chars_per_run: 2000000, date_start: null,
                planned: [], planned_chars: 0, chars_sent: 0, failures: [{ id: 3, language: 'es', message: 'Backend Error' }], error: null,
            });
        });

        await page.goto(`${url}?panel=translations`);

        await expect(page.locator('[data-cy="translation-languages-table-row"]').first()).toBeVisible();

        await expect(page.locator('[data-cy="translation-next-run"]')).toContainText('per-run limit is 2,000,000 characters');

        const run = page.locator('[data-cy="translation-runs-table-row"]');

        await expect(run).toHaveCount(1);

        await expect(run).toContainText('Dry run');

        await run.locator('summary').click();

        await expect(run).toContainText('Backend Error');

        page.once('dialog', (dialog) => dialog.accept());

        await page.locator('[data-cy="retranslate-ids"]').fill('3');

        await page.locator('[data-cy="retranslate-language-es"]').check();

        await page.locator('[data-cy="retranslate-submit"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText(/Marked \d+ translation/);
    });

    test('Compares two possible duplicate reports, merges them and undoes the merge', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=duplicates`);

        await page.locator('[data-cy="duplicate-kind"]').selectOption('reports');

        await page.locator('[data-cy="compare-candidate"]').first().click();

        const modal = page.locator('[data-cy="report-diff"]');

        await expect(modal).toBeVisible();

        await expect(page.locator('[data-cy="diff-row-title"]')).toBeVisible();

        await page.locator('[data-cy="merge-reports-button"]').click();

        await expect(modal).toBeHidden();

        await page.goto(`${url}?panel=merge-split`);

        const operation = page.locator('[data-cy="operations-row"]').first();

        await expect(operation).toContainText('Merged report');

        page.once('dialog', (dialog) => dialog.accept());

        await operation.locator('[data-cy="undo-operation"]').click();

        await expect(operation).toContainText('Already undone');
    });

    test('Links a submitter to their submissions in the review queue', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=submitters`);

        await page.locator('[data-cy="submitter-queue-link"]').first().click();

        await expect(page).toHaveURL(/\/apps\/submitted\/\?.*rejected=1.*sort=status/);

        await expect(page.locator('[data-cy="clear-filters"]')).toBeVisible();

        await expect(page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions')).toBeChecked();
    });

    test('Splits an incident and undoes the split', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`${url}?panel=merge-split`);

        await page.locator('[data-cy="split-incident"]').fill('3');

        await page.locator('[data-cy="split-load"]').click();

        await page.locator('[data-cy="split-report"]').last().check();

        await page.locator('[data-cy="split-title"]').fill('A separate incident');

        await page.locator('[data-cy="split-button"]').click();

        const operation = page.locator('[data-cy="operations-row"]').first();

        await expect(operation).toContainText('Split');

        page.once('dialog', (dialog) => dialog.accept());

        await operation.locator('[data-cy="undo-operation"]').click();

        await expect(operation).toContainText('Already undone');
    });

    test('Shows the console in the reader’s language', async ({ page, login }) => {

        await reset();

        await login(editor);

        await page.goto(`/es${url}`);

        await expect(page.locator('[data-cy="editor-console"] h1')).toHaveText('Consola del editor');

        await expect(page.locator('[data-cy="panel-inbox"] h2')).toHaveText('Bandeja de revisión');
    });

    test('Links to the console from an editor’s account page', async ({ page, login }) => {

        await login(editor);

        await page.goto('/account');

        await page.locator('[data-cy="account-editor-tools"] a').click();

        await expect(page.locator('[data-cy="editor-console"]')).toBeVisible();
    });
});
