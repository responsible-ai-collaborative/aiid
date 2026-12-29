import { expect } from '@playwright/test';
import { test } from '../../utils';
import { execute, init } from '../../memory-mongo';

/** The editor console. SEE: src/pages/apps/editor.js, server/fields/editorConsole.ts */

test.describe('Editor console', () => {

    const url = '/apps/editor';

    const editor = { customData: { roles: ['incident_editor'], first_name: 'Test', last_name: 'Editor' } };

    // The console's own collections aren't part of the default seed, so each test starts them empty.
    const reset = () => init({
        history: { incident_operations: [] },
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

        await expect(page.locator('[data-cy="incomplete-incidents-row"]').first()).toBeVisible();

        const panels = [
            ['incomplete-reports', 'panel-incomplete-reports'],
            ['integrity', 'panel-integrity'],
            ['duplicates', 'panel-duplicates'],
            ['merge-split', 'panel-merge-split'],
            ['activity', 'panel-activity'],
            ['most-edited', 'panel-most-edited'],
            ['submitters', 'panel-submitters'],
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

        await page.goto(url);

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

        page.once('dialog', (dialog) => dialog.accept());

        await page.locator('[data-cy="merge-button"]').click();

        const operation = page.locator('[data-cy="operations-row"]').first();

        await expect(operation).toContainText('Test Editor');

        page.once('dialog', (dialog) => dialog.accept());

        await operation.locator('[data-cy="undo-operation"]').click();

        await expect(operation).toContainText('Already undone');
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

        await expect(page.locator('[data-cy="panel-incomplete-incidents"] h2')).toHaveText('Incidentes incompletos');
    });

    test('Links to the console from an editor’s account page', async ({ page, login }) => {

        await login(editor);

        await page.goto('/account');

        await page.locator('[data-cy="account-editor-tools"] a').click();

        await expect(page.locator('[data-cy="editor-console"]')).toBeVisible();
    });
});
