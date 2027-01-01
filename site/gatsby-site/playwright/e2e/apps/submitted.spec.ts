import { expect } from '@playwright/test';
import { gql } from 'graphql-tag';
import { isArray } from 'lodash';
import { init, seedCollection } from '../../memory-mongo';
import { fillAutoComplete, mockDate, query, setEditorText, test } from '../../utils';
import { ObjectId } from 'mongodb';
import { DBSubmission } from '../../../server/interfaces';
import sinon from 'sinon';

test.describe('Submitted reports', () => {
    const url = '/apps/submitted';

    // One test below pins the clock with `sinon.stub(global, 'Date')`. Restored here
    // so the stub cannot leak into later tests in the same worker, where it made
    // every login's magic link and session expire on creation.
    test.afterEach(() => {
        sinon.restore();
    });

    const getSubmissions = async () => {
        const { data: { submissions } } = await query({
            query: gql`{
                submissions {
                    _id
                    title
                    submitters
                    incident_date
                    incident_editors {
                       userId
                    }
                    status
                    rejection_reason
                    text
                    snippet_max_characters
                }
            }
        `,
        });

        return submissions;
    }

    test('Loads submissions', async ({ page, login }) => {

        await init();

        // The queue is read through the API, which requires a login
        // (SEE: server/apiAccess.ts). A subscriber is used because the assertions
        // below describe the read-only view, without the editor's review buttons.
        await login({ customData: { roles: ['subscriber'] } });

        const submissions = await getSubmissions();

        await page.goto(url);

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]')).toHaveCount(submissions.length);

        for (let index = 0; index < submissions.length; index++) {
            const report = submissions[index];
            const row = page.locator('[data-cy="submissions"] [data-cy="row"]').nth(index);

            await expect(row.locator('[data-cy="cell"] [data-cy="review-submission"]')).not.toBeVisible();

            const keys = ['title', 'submitters', 'incident_date', 'incident_editors', 'status'];

            for (let cellIndex = 0; cellIndex < keys.length; cellIndex++) {
                if (report[keys[cellIndex]]) {
                    let value = report[keys[cellIndex]];

                    if (isArray(value)) {

                        if (keys[cellIndex] === 'incident_editors') {
                            value = value.map((s) => s.userId);
                        }

                        for (let i = 0; i < value.length; i++) {
                            await expect(row.locator('[data-cy="cell"]').nth(cellIndex)).toContainText(value[i]);
                        }
                    }
                    else {

                        await expect(row.locator('[data-cy="cell"]').nth(cellIndex)).toContainText(value);
                    }

                }
            }
        }
    });

    test('Promotes a submission to a new report and links it to a new incident', async ({ page, login }) => {
        await init();

        await login();

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`); 

        await page.locator('select[data-cy="promote-select"]').selectOption('Incident');

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText('Successfully promoted submission to Incident 5 and Report 10');

        const { data: { incidents } } = await query({
            query: gql`{
                incidents {
                    incident_id
                    title
                    reports {
                        report_number
                    }
                }
            }
        `,
        });

        expect(incidents.find((i) => i.incident_id === 4).reports.map((r) => r.report_number)).toContain(9);
    });

    test('Promotes a submission to a new report and links it to an existing incident', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await fillAutoComplete(page, '#input-incident_ids', 'Inc', 'Incident 1');

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-to-report-button"]').click();

        await expect(page.locator('[data-cy="toast"]')).toContainText('Successfully promoted submission to Incident 1 and Report 10');

        const { data: { incidents } } = await query({
            query: gql`{
                incidents {
                    incident_id
                    title
                    reports {
                        report_number
                    }
                }
            }
        `,
        });

        expect(incidents.find((i) => i.incident_id === 1).reports.map((r) => r.report_number)).toContain(10);
    });

    test('Promotes a submission to a new report and links it to multiple incidents', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await fillAutoComplete(page, '#input-incident_ids', 'inci', 'Incident 2');
        await fillAutoComplete(page, '#input-incident_ids', 'Kron', 'Kronos');

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-to-report-button"]').click();

        await expect(page.getByText('Successfully promoted submission to Incident 2 and Report 10')).toBeVisible();
        await expect(page.getByText('Successfully promoted submission to Incident 3 and Report 10')).toBeVisible();

        const { data: { incidents } } = await query({
            query: gql`{
                incidents {
                    incident_id
                    title
                    reports {
                        report_number
                    }
                }
            }
        `,
        });

        expect(incidents.find((i) => i.incident_id === 2).reports.map((r) => r.report_number)).toContain(10);
        expect(incidents.find((i) => i.incident_id === 3).reports.map((r) => r.report_number)).toContain(10);
    });

    test('Displays correct button text when multiple incidents are selected', async ({ page, login }) => {
        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await fillAutoComplete(page, '#input-incident_ids', 'inci', 'Incident 2');
        await fillAutoComplete(page, '#input-incident_ids', 'Kron', 'Kronos');

        await expect(page.locator('[data-cy="promote-to-report-button"]')).toContainText('Add to incidents 2, 3');
    });

    test('Promotes a submission to a new issue', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.locator('select[data-cy="promote-select"]').selectOption('Issue');

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText('Successfully promoted submission to Issue 10');

        const { data: { reports } } = await query({
            query: gql`{
                reports {
                    report_number
                }
            }
        `,
        });

        expect(reports.find((r) => r.report_number === 9)).toBeDefined();
    });

    test('Promotes a submission to a new issue without Incident Data', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.locator('input[name="incident_title"]').fill('');
        await page.locator('input[name="incident_date"]').fill('');
        await page.locator('textarea[name="description"]').fill('');
        await page.locator('[data-cy="developers-input"] .rbt-close').click();
        await page.locator('[data-cy="deployers-input"] .rbt-close').click();
        await page.locator('[data-cy="implicated_systems-input"] .rbt-close').click();
        await page.locator('[data-cy="harmed_parties-input"] .rbt-close').click();

        await page.locator('select[data-cy="promote-select"]').selectOption('Issue');

        await expect(page.locator('[data-cy="incident-data-section"]')).not.toBeVisible();

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText('Successfully promoted submission to Issue 10');

        const { data: { reports } } = await query({
            query: gql`{
                reports {
                    report_number
                }
            }
        `,
        });

        expect(reports.find((r) => r.report_number === 9)).toBeDefined();
    });

    test('Remembers the Dates sort direction and date field across reloads', async ({ page, login }) => {

        // Editors work through the queue over many visits; the sort they chose used to
        // reset on every return. SEE: #4035 and src/components/submissions/SubmissionList.js

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        const datesHeader = page.locator('[data-cy="submissions"] th', { hasText: 'Dates' });

        const sortButton = datesHeader.locator('button[title="Toggle SortBy"]');

        await expect(sortButton).not.toHaveClass(/text-blue-500/);

        // Sort by the date field once (ascending) and switch the field to the published date.
        await sortButton.click();

        await expect(sortButton).toHaveClass(/text-blue-500/);

        await datesHeader.locator('select').selectOption('date_published');

        const orderAfterSorting = await page.locator('[data-cy="submissions"] [data-cy="row"] [data-cy="cell"]:first-child').allTextContents();

        await page.reload();

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        await expect(datesHeader.locator('button[title="Toggle SortBy"]')).toHaveClass(/text-blue-500/);

        await expect(datesHeader.locator('select')).toHaveValue('date_published');

        expect(await page.locator('[data-cy="submissions"] [data-cy="row"] [data-cy="cell"]:first-child').allTextContents()).toEqual(orderAfterSorting);

        // Leaving and coming back keeps it too.
        await page.goto('/');

        await page.goto(url);

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        await expect(datesHeader.locator('button[title="Toggle SortBy"]')).toHaveClass(/text-blue-500/);

        await expect(datesHeader.locator('select')).toHaveValue('date_published');
    });

    test('Remembers the page size across reloads', async ({ page, login }) => {

        // The page-size menu used to reset to "Show 10" on every visit. SEE: #4179 and
        // src/components/submissions/SubmissionList.js

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        const pagination = page.locator('[data-cy="submissions"] .pagination');

        // Defaults to Show 10 when nothing has been saved.
        await expect(pagination.getByRole('button', { name: 'Show 10' })).toBeVisible();

        await pagination.getByRole('button', { name: 'Show 10' }).click();

        await page.getByRole('menuitem', { name: 'Show all' }).click();

        await expect(pagination.getByRole('button', { name: 'Show all' })).toBeVisible();

        await page.reload();

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        await expect(pagination.getByRole('button', { name: 'Show all' })).toBeVisible();

        // Leaving and coming back keeps it too.
        await page.goto('/');

        await page.goto(url);

        await expect(page.locator('[data-cy="submissions"] [data-cy="row"]').first()).toBeVisible();

        await expect(pagination.getByRole('button', { name: 'Show all' })).toBeVisible();

        // Choosing another size replaces the saved one.
        await pagination.getByRole('button', { name: 'Show all' }).click();

        await page.getByRole('menuitem', { name: 'Show 50' }).click();

        await page.reload();

        await expect(pagination.getByRole('button', { name: 'Show 50' })).toBeVisible();
    });

    test('Rejects a submission', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);


        page.on('dialog', dialog => dialog.accept());

        // Rejecting marks the submission and keeps it. SEE: #4085
        await page.locator('[data-cy="rejection-reason-input"]').fill('Not an AI incident');

        await expect(page.locator('[data-cy="saving-status"]')).toContainText('Changes saved');

        const rejectResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'RejectSubmission');

        await page.locator('[data-cy="reject-button"]').click();

        await rejectResponse;

        const updated = await getSubmissions();

        expect(updated.find((s) => s._id === submissions[0]._id)).toMatchObject({ status: 'rejected', rejection_reason: 'Not an AI incident' });
    });

    test('Restores a rejected submission from the edit page', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="rejection-reason-input"]').fill('Rejected by mistake');

        await expect(page.locator('[data-cy="saving-status"]')).toContainText('Changes saved');

        const rejectResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'RejectSubmission');

        await page.locator('[data-cy="reject-button"]').click();

        await rejectResponse;

        // The edit page redirects to the queue; reopen the rejected submission.
        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        await expect(page.locator('[data-cy="rejection-notice"]')).toContainText('Rejected');
        await expect(page.locator('[data-cy="rejection-reason"]')).toHaveText('Rejected by mistake');
        await expect(page.locator('[data-cy="promote-button"]')).toBeDisabled();

        const restoreResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'RestoreSubmission');

        await page.locator('[data-cy="restore-button"]').click();

        await restoreResponse;

        await expect(page.locator('[data-cy="status-select"]')).toHaveValue('pendingReview');

        const updated = await getSubmissions();

        expect(updated.find((s) => s._id === submissions[0]._id)).toMatchObject({ status: 'pendingReview', rejection_reason: null });
    });

    test('Filters the queue from the address and keeps the address up to date', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        const title = submissions[1].title;

        const matching = submissions.filter((s) => s.title.toLowerCase().includes(title.toLowerCase()));

        await page.goto(url + `?title=${encodeURIComponent(title)}`);

        await expect(page.locator('[data-cy="input-filter-Title"]')).toHaveValue(title);

        await expect(page.locator('[data-cy="row"]')).toHaveCount(matching.length);

        await page.locator('[data-cy="clear-filters"]').click();

        await expect(page.locator('[data-cy="row"]')).toHaveCount(Math.min(submissions.length, 10));

        await expect(page).not.toHaveURL(/title=/);

        await expect(page.locator('[data-cy="clear-filters"]')).toHaveCount(0);

        // Filters set on the page are written into the address.
        await page.locator('[data-cy="input-filter-Title"]').fill('sample');

        await expect(page).toHaveURL(/title=sample/);

        await expect(page.locator('[data-cy="clear-filters"]')).toBeVisible();

        // A link can show rejected submissions without changing what the queue remembers.
        await page.goto(url + '?rejected=1&sort=status');

        await expect(page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions')).toBeChecked();

        await page.goto(url);

        await expect(page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions')).not.toBeChecked();
    });

    test('Hides rejected submissions by default and shows them on request', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        page.on('dialog', dialog => dialog.accept());

        await expect(page.locator('[data-cy="saving-status"]')).toContainText('Changes saved');

        const rejectResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'RejectSubmission');

        await page.locator('[data-cy="reject-button"]').click();

        await rejectResponse;

        await page.goto(url);

        await expect(page.locator('[data-cy="row"]')).toHaveCount(submissions.length - 1);

        // The toggle sits in the Status column header. SEE: #4180
        await expect(page.locator('[data-cy="header-status"]')).toContainText('Show rejected submissions');

        await page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions').check({ force: true });

        await expect(page.locator('[data-cy="row"]')).toHaveCount(submissions.length);

        const rejectedRow = page.locator(`[data-cy="row"]:has([data-testid="select-submission-${submissions[0]._id}"])`);

        await expect(rejectedRow).toContainText('Rejected');

        // The queue remembers the choice.
        await page.reload();

        await expect(page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions')).toBeChecked();

        // Restore from the row.
        const restoreResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'RestoreSubmission');

        await rejectedRow.locator('[data-cy="restore-submission"]').click();

        await restoreResponse;

        await expect(rejectedRow).toContainText('Pending Review');

        const updated = await getSubmissions();

        expect(updated.find((s) => s._id === submissions[0]._id).status).toBe('pendingReview');
    });

    test('Edits a submission - update just a text', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        const text = '## Another one\n\n**More markdown**\n\nAnother paragraph with more text to reach the minimum character count!';

        await setEditorText(page, text);

        await page.waitForResponse((response) => response.request()?.postData()?.includes('UpdateSubmission'));

        const updated = await getSubmissions();

        expect(updated.find((s) => s._id === submissions[0]._id).text).toContain(text);
    });

    test('Shows a live character count and the limit while editing the text', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        const counter = page.locator('[data-cy="text-character-count"]');

        await expect(counter).toHaveText(`${submissions[0].text.length.toLocaleString('en-US')} / 50,000 characters`);

        await setEditorText(page, 'y'.repeat(2345));

        await expect(counter).toHaveText('2,345 / 50,000 characters');
    });

    test('Edits a submission - update max characters', async ({ page, login }) => {

        await init();

        const submissions = await getSubmissions();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=${submissions[0]._id}`);

        await page.locator('[label="Maximum Displayed Characters"]').clear();
        await page.locator('[label="Maximum Displayed Characters"]').type("100");

        await page.waitForResponse((response) => response.request()?.postData()?.includes('UpdateSubmission'));

        const updated = await getSubmissions();

        expect(updated.find((s) => s._id === submissions[0]._id).snippet_max_characters).toEqual(100);
    });

    test('Edits a submission - uses fetch info', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.locator('input[name="url"]').fill('https://arstechnica.com/gadgets/2017/11/youtube-to-crack-down-on-inappropriate-content-masked-as-kids-cartoons/');
        await page.click('[data-cy="fetch-info"]');

        await page.waitForResponse(response => response.url().includes('/api/parseNews') && response.status() === 200);

        await expect(page.locator('input[label="Title"]')).toHaveValue('YouTube to crack down on inappropriate content masked as kids’ cartoons');
    });

    test('Does not allow promotion of submission to Incident if schema is invalid (missing Description)', async ({ page, login }) => {

        const submissions: DBSubmission[] = [{
            _id: new ObjectId('5d34b8c29ced494f010ed469'),
            authors: ["Author 1", "Author 2"],
            cloudinary_id: "sample_cloudinary_id",
            date_downloaded: "2021-09-14",
            date_modified: "2021-09-14T00:00:00.000Z",
            date_published: "2021-09-14",
            date_submitted: "2021-09-14T00:00:00.000Z",
            deployers: ["entity-1"],
            developers: ["entity-2"],
            harmed_parties: ["entity-3"],
            incident_editors: ["editor1"],
            image_url: "https://sample_image_url.com",
            language: "en",
            source_domain: "example.com",
            submitters: ["Submitter 1", "Submitter 2"],
            tags: ["tag1", "tag2"],
            text: "Sample text that must have at least 80 characters, so I will keep writing until I reach the minimum number of characters.",
            title: "Sample title",
            url: "http://example.com",
            user: "6737a6e881955aa4905ccb04",
            incident_title: "Incident title",
            incident_date: "2021-09-14",
            editor_notes: "",
            implicated_systems: ["entity-1"],
            snippet_max_characters: 1000000,
        }]

        await init({ aiidprod: { submissions } });

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=5d34b8c29ced494f010ed469`);

        await page.locator('select[data-cy="promote-select"]').selectOption('Incident');

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]')).toContainText('Description is required');
    });

    test('Does not allow promotion of submission to Issue if schema is invalid (missing Title)', async ({ page, login }) => {

        const submissions: DBSubmission[] = [{
            _id: new ObjectId('5d34b8c29ced494f010ed469'),
            authors: ["Author 1", "Author 2"],
            cloudinary_id: "sample_cloudinary_id",
            date_downloaded: "2021-09-14",
            date_modified: "2021-09-14T00:00:00.000Z",
            date_published: "2021-09-14",
            date_submitted: "2021-09-14T00:00:00.000Z",
            deployers: ["entity-1"],
            developers: ["entity-2"],
            harmed_parties: ["entity-3"],
            incident_editors: ["editor1"],
            image_url: "https://sample_image_url.com",
            language: "en",
            source_domain: "example.com",
            submitters: ["Submitter 1", "Submitter 2"],
            tags: ["tag1", "tag2"],
            text: "Sample text that must have at least 80 characters, so I will keep writing until I reach the minimum number of characters.",
            url: "http://example.com",
            user: "6737a6e881955aa4905ccb04",
            incident_title: "Incident title",
            incident_date: "2021-09-14",
            editor_notes: "",
            description: 'Sarasa',
            title: "",
            implicated_systems: ["entity-1"],
            snippet_max_characters: 1000000,
        }]

        await init({ aiidprod: { submissions } });

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=5d34b8c29ced494f010ed469`);

        await page.locator('select[data-cy="promote-select"]').selectOption('Issue');

        await expect(page.locator('[data-cy="incident-data-section"]')).not.toBeVisible();

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText('*Title must have at least 6 characters');
    });

    test('Should display an error message if Date Published is not in the past', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.fill('input[name="date_published"]', '3000-01-01');

        await expect(page.locator('[data-cy="submission-form"]')).toContainText('Date must be in the past');
    });

    test('Should display an error message if Date Downloaded is not in the past', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.fill('input[name="date_downloaded"]', '3000-01-01');

        await expect(page.locator('[data-cy="submission-form"]')).toContainText('Date must be in the past');
    });


    test('Edits a submission - submitters are Anonymous if left blank', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        // Deletes submitters tags
        await page.locator('[data-cy="submitters-input"] .rbt-close').first().click();
        await page.locator('[data-cy="submitters-input"] .rbt-close').first().click();

        // Expects the submitters input to be empty
        await expect(page.locator('[data-cy="submitters-input"]')).toHaveText('');

        await expect(page.locator('[data-cy="saving-status"]')).toHaveText('Changes saved');

        const { data: { submissions } } = await query({
          query: gql`{
              submissions {
                  _id
                  submitters
              }
          }
      `,
      });

      expect(submissions.find((s) => s._id === '6140e4b4b9b4f7b3b3b1b1b1').submitters).toEqual(['Anonymous']);
    });

    test('Edits a submission - should not allow empty entities', async ({ page, login }) => {

      await init();

      await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

      await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

      await page.locator('input[name="deployers"]').fill('');
      await page.keyboard.press('Enter');

      await page.locator('input[name="developers"]').fill('');
      await page.keyboard.press('Enter');

      await page.locator('input[name="harmed_parties"]').fill('');
      await page.keyboard.press('Enter');

      const { data: { submissions } } = await query({
        query: gql`{
            submissions {
                _id
                deployers {
                    entity_id
                }
                developers {
                    entity_id
                }
                harmed_parties {
                    entity_id
                }
            }
        }
    `,
      });

      expect(submissions.find((s) => s._id === '6140e4b4b9b4f7b3b3b1b1b1').deployers).toHaveLength(1);
      expect(submissions.find((s) => s._id === '6140e4b4b9b4f7b3b3b1b1b1').developers).toHaveLength(1);
      expect(submissions.find((s) => s._id === '6140e4b4b9b4f7b3b3b1b1b1').harmed_parties).toHaveLength(1);
    });

    test('Claims a submission', async ({ page, login }) => {

        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        const updateResponse = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'UpdateSubmission');

        await page.click('[data-cy="claim-submission"]');

        await updateResponse;


        const { data: { submissions } } = await query({
            query: gql`{
                submissions {
                    _id
                    incident_editors {
                        userId
                    }
                }
            }
        `,
        });

        expect(submissions.find((s) => s._id === '6140e4b4b9b4f7b3b3b1b1b1').incident_editors.map((e) => e.userId)).toContain(userId);
    });

    test('Unclaims a submission', async ({ page, login }) => {

        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        const submissions: DBSubmission[] = [{
            _id: new ObjectId('63f3d58c26ab981f33b3f9c7'),
            authors: ["Author 1", "Author 2"],
            cloudinary_id: "sample_cloudinary_id",
            date_downloaded: "2021-09-14",
            date_modified: "2021-09-14T00:00:00.000Z",
            date_published: "2021-09-14",
            date_submitted: "2021-09-14T00:00:00.000Z",
            deployers: ["entity-1"],
            developers: ["entity-2"],
            harmed_parties: ["entity-3"],
            incident_editors: [userId],
            image_url: "https://sample_image_url.com",
            language: "en",
            source_domain: "example.com",
            submitters: ["Submitter 1", "Submitter 2"],
            tags: ["tag1", "tag2"],
            text: "Sample text that must have at least 80 characters, so I will keep writing until I reach the minimum number of characters.",
            url: "http://example.com",
            user: "6737a6e881955aa4905ccb04",
            incident_title: "Incident title",
            incident_date: "2021-09-14",
            editor_notes: "",
            description: 'Sarasa',
            title: "Already Claimed",
            implicated_systems: [],
            snippet_max_characters: 1000000,
        }]

        await seedCollection({ name: 'submissions', docs: submissions, drop: false });

        await page.goto(url);

        const response = page.waitForResponse((response) => response.request()?.postDataJSON()?.operationName == 'UpdateSubmission');

        await page.getByText('Unclaim', { exact: true }).click();

        await response;

        const { data: { submissions: updated } } = await query({
            query: gql`{
                submissions {
                    _id
                    incident_editors {
                        userId
                    }
                }
            }
        `,
    });

        expect(updated.find((s) => s._id === '63f3d58c26ab981f33b3f9c7').incident_editors.map((e) => e.userId)).not.toContain(userId);
    });

    test('Should maintain current page while claiming', async ({ page, login }) => {

        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        const submissions: DBSubmission[] = Array.from(Array(10).keys()).map(i => {

            return {
                authors: ["Author 1", "Author 2"],
                cloudinary_id: "sample_cloudinary_id",
                date_downloaded: "2021-09-14",
                date_modified: "2021-09-14T00:00:00.000Z",
                date_published: "2021-09-14",
                date_submitted: "2021-09-14T00:00:00.000Z",
                deployers: ["entity-1"],
                developers: ["entity-2"],
                harmed_parties: ["entity-3"],
                incident_editors: [userId],
                image_url: "https://sample_image_url.com",
                language: "en",
                source_domain: "example.com",
                submitters: ["Submitter 1", "Submitter 2"],
                tags: ["tag1", "tag2"],
                text: "Sample text that must have at least 80 characters, so I will keep writing until I reach the minimum number of characters.",
                url: "http://example.com",
                user: "6737a6e881955aa4905ccb04",
                incident_title: "Incident title",
                incident_date: "2021-09-14",
                editor_notes: "",
                description: 'Sarasa',
                title: "Submission " + i,
                implicated_systems: []
            }
        })

        await seedCollection({ name: 'submissions', docs: submissions, drop: false });

        await page.goto(url);

        await page.click('.pagination button:has-text("Next")');
        await page.click('[data-cy="claim-submission"]');

        await expect(page.locator('.pagination [aria-current="page"] button')).toHaveText('2');
    });

    test('Should reject selected Quick Add URLs once and keep failed URLs selected for retry', async ({ page, login }) => {
        const quickadd = ['remove', 'retry', 'keep', 'stale'].map(path => ({
            _id: new ObjectId(),
            url: `https://example.com/${path}`,
            source_domain: 'example.com',
            date_submitted: '2025-01-01',
        }));
        await init({ aiidprod: { quickadd } }, { drop: true });
        await login({ customData: { roles: ['admin'] } });
        await page.goto(url);

        const selectAll = page.getByRole('checkbox', { name: 'Select all visible' });
        const [remove, retry, keep, stale] = quickadd.map(({ url }) =>
            page.getByRole('checkbox', { name: `Select ${url}`, exact: true })
        );
        const reject = page.getByRole('button', { name: 'Reject selected (3)' });
        await expect(page.getByRole('button', { name: 'Reject selected (0)' })).toBeDisabled();
        await selectAll.check();
        await expect(page.getByRole('button', { name: 'Reject selected (4)' })).toBeVisible();
        await keep.uncheck();
        await expect(reject).toBeEnabled();

        page.once('dialog', dialog => dialog.dismiss());
        await reject.click();
        await expect(remove).toBeChecked();
        await expect(retry).toBeChecked();

        // Another admin removed the last URL after the page loaded.
        await seedCollection({ name: 'quickadd', docs: quickadd.slice(0, 3) });

        let failed = false;
        await page.route('**/api/graphql', async route => {
            const body = route.request().postDataJSON();
            if (!failed && body?.operationName === 'DeleteOneQuickAdd' &&
                body.variables.filter._id.EQ === quickadd[1]._id.toHexString()) {
                failed = true;
                return route.fulfill({ json: { errors: [{ message: 'Deletion failed' }] } });
            }
            return route.fallback();
        });

        let confirmations = 0;
        page.on('dialog', dialog => {
            confirmations++;
            return dialog.accept();
        });
        await reject.click();
        const retryButton = page.getByRole('button', { name: 'Reject selected (1)' });
        await expect(retryButton).toBeEnabled();
        expect(confirmations).toBe(1);
        await expect(remove).toHaveCount(0);
        await expect(stale).toHaveCount(0);
        await expect(retry).toBeChecked();
        await expect(keep).not.toBeChecked();

        await retryButton.click();
        await expect(retry).toHaveCount(0);
        expect(confirmations).toBe(2);
        await page.reload();
        await expect(keep).toBeVisible();
        await expect(remove).toHaveCount(0);
        await expect(retry).toHaveCount(0);
    });

    test('Should display "No reports found" if no quick adds are found', async ({ page, login }) => {

        await init({ aiidprod: { quickadd: [] } }, { drop: true });

        await login();

        await page.goto(url);


        await expect(page.locator('[data-cy="no-results"]')).toContainText('No reports found');
    });

    test('Should display submission image on edit page', async ({ page, login }) => {

        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await expect(page.locator('[data-cy="image-preview-figure"] img')).toHaveAttribute(
            'src',
            'https://res.cloudinary.com/pai/image/upload/f_auto/q_auto/v1/reports/s3.amazonaws.com/ledejs/resized/s2020-pasco-ilp/600/nocco5.jpg'
        );
    });

    test('Should display fallback image on edit modal if submission does not have an image', async ({ page, login }) => {

        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        const submissions: DBSubmission[] = [{
            _id: new ObjectId('63f3d58c26ab981f33b3f9c7'),
            authors: ["Author 1", "Author 2"],
            cloudinary_id: "sample_cloudinary_id",
            date_downloaded: "2021-09-14",
            date_modified: "2021-09-14T00:00:00.000Z",
            date_published: "2021-09-14",
            date_submitted: "2021-09-14T00:00:00.000Z",
            deployers: ["entity-1"],
            developers: ["entity-2"],
            harmed_parties: ["entity-3"],
            incident_editors: [userId],
            image_url: "null",
            language: "en",
            source_domain: "example.com",
            submitters: ["Submitter 1", "Submitter 2"],
            tags: ["tag1", "tag2"],
            text: "Sample text that must have at least 80 characters, so I will keep writing until I reach the minimum number of characters.",
            url: "http://example.com",
            user: "6737a6e881955aa4905ccb04",
            incident_title: "Incident title",
            incident_date: "2021-09-14",
            editor_notes: "",
            description: 'Sarasa',
            title: "Already Claimed",
            implicated_systems: []
        }]

        await seedCollection({ name: 'submissions', docs: submissions, drop: false });


        await page.goto(url + `?editSubmission=63f3d58c26ab981f33b3f9c7`);


        await expect(page.locator('[data-cy="image-preview-figure"] canvas')).toBeVisible();
    });

    test('Edits a submission - links to existing incident - Incident Data should be hidden', async ({ page, login }) => {
        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.fill(`input[name="incident_ids"]`, '1');

        await page.waitForSelector(`[role="option"]`);

        await fillAutoComplete(page, '#input-incident_ids', 'inci', 'Incident 1');

        await expect(page.locator('[data-cy="incident-data-section"]')).not.toBeVisible();
    });

    test('Should keep all the appropriate fields from the Submission', async ({ page, login }) => {
        await init();

        await login();


        // // mock new Date()
        const mockDate = new Date('2025-09-24 19:30:00');
        const dateStub = sinon.stub(global, 'Date') as any;
        dateStub.returns(mockDate);
        dateStub.now = () => mockDate.getTime();
        dateStub.parse = () => mockDate.getTime();

        await page.goto(url + `?editSubmission=6140e4b4b9b4f7b3b3b1b1b1`);

        await page.locator('select[data-cy="promote-select"]').selectOption('Incident');

        page.on('dialog', dialog => dialog.accept());

        await page.locator('[data-cy="promote-button"]').click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText('Successfully promoted submission to Incident 5 and Report 10');

        const { data: { incident } } = await query({
            query: gql`{
                incident(sort: { incident_id: DESC }) {
                    _id
                    AllegedDeployerOfAISystem {
                        entity_id
                    }
                    AllegedDeveloperOfAISystem {
                        entity_id
                    }
                    AllegedHarmedOrNearlyHarmedParties {
                        entity_id
                    }
                    implicated_systems {
                        entity_id
                    }
                    date
                    description
                    editor_dissimilar_incidents
                    editor_notes
                    editors {
                        userId
                    }
                    editor_similar_incidents
                    embedding {
                        from_reports
                        vector
                    }
                    date_modified
                    flagged_dissimilar_incidents
                    incident_id
                    nlp_similar_incidents {
                        incident_id
                        similarity
                    }
                    title
                    tsne {
                        x
                        y
                    }
                    reports {
                        report_number
                        user {
                            userId
                        }
                    }
                }
            }
        `,
        });

        expect(incident).toMatchObject({
            _id: expect.any(String),
            AllegedDeployerOfAISystem: [
                {
                    entity_id: "entity-1",
                },
            ],
            AllegedDeveloperOfAISystem: [
                {
                    entity_id: "entity-2",
                },
            ],
            AllegedHarmedOrNearlyHarmedParties: [
                {
                    entity_id: "entity-3",
                },
            ],
            implicated_systems: [
                {
                    entity_id: "entity-1",
                },
            ],
            date: "2021-09-14",
            description: "Sample description",
            editor_dissimilar_incidents: [],
            editor_notes: "This is an editor note",
            editors: [],
            editor_similar_incidents: [],
            embedding: null,
            date_modified: new Date(),
            flagged_dissimilar_incidents: [],
            incident_id: 5,
            nlp_similar_incidents: [],
            title: "Incident title",
            tsne: null,
            reports: [
                {
                    report_number: 10,
                    user: {
                        userId: "6737a6e881955aa4905ccb04",
                    },
                },
            ],

        })
    });

    test('Should perform a bulk claim on all submissions', async ({ page, login }) => {
        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        const { data: { submissions } } = await query({
            query: gql`{
                submissions {
                    _id
                }
            }
        `,
        });
        // Select all submissions
        await page.getByTestId("select-all-submissions").click({force: true});
        await page.getByTestId("select-all-submissions").check({force: true});

        page.on('dialog', dialog => dialog.accept());

        // Select claim option
        await page.getByTestId("bulk-action-select").selectOption('claim');

        // Click on bulk action button
        await page.getByTestId("bulk-action-button").click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully claimed ${submissions.length} submissions`);


        const { data: { submissions: updatedSubmissions } } = await query({
          query: gql`{
              submissions(filter: { incident_editors: { EQ: "${userId}" } }) {
                  _id
                  incident_editors {
                      userId
                  }
              }
          }
        `,
        });

        expect(updatedSubmissions.length).toBe(submissions.length);
    });

    test('Should perform a bulk unclaim on all submissions', async ({ page, login }) => {
        await init();

        const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        const { data: { submissions } } = await query({
            query: gql`{
                submissions {
                    _id
                }
            }
        `,
        });
        // Select all submissions
        await page.getByTestId("select-all-submissions").click({force: true});
        await page.getByTestId("select-all-submissions").check({force: true});

        page.on('dialog', dialog => dialog.accept());

        // Select unclaim option
        await page.getByTestId("bulk-action-select").selectOption('unclaim');

        // Click on bulk action button
        await page.getByTestId("bulk-action-button").click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully unclaimed ${submissions.length} submissions`);


        const { data: { submissions: updatedSubmissions } } = await query({
          query: gql`{
              submissions(filter: { incident_editors: { EQ: "${userId}" } }) {
                  _id
                  incident_editors {
                      userId
                  }
              }
          }
        `,
        });

        expect(updatedSubmissions.length).toBe(0);
    });

    test('Should perform a bulk to reject all submissions', async ({ page, login }) => {
        await init();

        await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

        await page.goto(url);

        const { data: { submissions } } = await query({
            query: gql`{
                submissions {
                    _id
                }
            }
        `,
        });
        // Select all submissions
        await page.getByTestId("select-all-submissions").click({force: true});
        await page.getByTestId("select-all-submissions").check({force: true});

        page.on('dialog', dialog => dialog.accept());

        // Select reject option
        await page.getByTestId("bulk-action-select").selectOption('reject');

        // Click on bulk action button
        await page.getByTestId("bulk-action-button").click();

        await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully rejected ${submissions.length} submissions`);

        // Rejected submissions are kept, marked, and hidden from the queue by default. SEE: #4085
        const { data: { submissions: updatedSubmissions } } = await query({
          query: gql`{
              submissions {
                  _id
                  status
              }
          }
        `,
        });

        expect(updatedSubmissions.length).toBe(submissions.length);
        expect(updatedSubmissions.every((s) => s.status === 'rejected')).toBe(true);

        await expect(page.locator('[data-cy="row"]')).toHaveCount(0);

        await page.locator('[data-cy="header-status"]').getByTestId('show-rejected-submissions').check({ force: true });

        await expect(page.locator('[data-cy="row"]')).toHaveCount(submissions.length);
    });

    test('Should select and claim one submission', async ({ page, login }) => {
      await init();

      const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

      await page.goto(url);

      const { data: { submissions } } = await query({
          query: gql`{
              submissions {
                  _id
              }
          }
      `,
      });
      // Select all submissions
      const firstSubmission = submissions[0];
      await page.getByTestId(`select-submission-${firstSubmission._id}`).click({force: true});
      await page.getByTestId(`select-submission-${firstSubmission._id}`).check({force: true});

      page.on('dialog', dialog => dialog.accept());

      // Select claim option
      await page.getByTestId("bulk-action-select").selectOption('claim');

      // Click on bulk action button
      await page.getByTestId("bulk-action-button").click();

      await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully claimed 1 submission`);

      const { data: { submissions: updatedSubmissions } } = await query({
        query: gql`{
            submissions(filter: { incident_editors: { EQ: "${userId}" }, _id: { EQ: "${firstSubmission._id}" } }) {
                _id
                incident_editors {
                    userId
                }
            }
        }
      `,
    });

    expect(updatedSubmissions.length).toBe(1);
  });

  test('Should select and unclaim one submission', async ({ page, login }) => {
    await init();

    const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

    await page.goto(url);

    const { data: { submissions } } = await query({
        query: gql`{
            submissions {
                _id
            }
        }
    `,
    });
    // Select all submissions
    const firstSubmission = submissions[0];
    await page.getByTestId(`select-submission-${firstSubmission._id}`).click({force: true});
    await page.getByTestId(`select-submission-${firstSubmission._id}`).check({force: true});

    page.on('dialog', dialog => dialog.accept());

    // Select unclaim option
    await page.getByTestId("bulk-action-select").selectOption('unclaim');

    // Click on bulk action button
    await page.getByTestId("bulk-action-button").click();

    await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully unclaimed 1 submission`);

    const { data: { submissions: updatedSubmissions } } = await query({
      query: gql`{
          submissions(filter: { incident_editors: { EQ: "${userId}" }, _id: { EQ: "${firstSubmission._id}" } }) {
              _id
              incident_editors {
                  userId
              }
          }
      }
    `,
  });

  expect(updatedSubmissions.length).toBe(0);
  });

  test('Should select and reject one submission', async ({ page, login }) => {
    await init();

    const [userId] = await login({ customData: { first_name: 'Test', last_name: 'User', roles: ['incident_editor'] } });

    await page.goto(url);

    const { data: { submissions } } = await query({
        query: gql`{
            submissions {
                _id
            }
        }
    `,
    });
    // Select all submissions
    const firstSubmission = submissions[0];
    await page.getByTestId(`select-submission-${firstSubmission._id}`).click({force: true});
    await page.getByTestId(`select-submission-${firstSubmission._id}`).check({force: true});

    page.on('dialog', dialog => dialog.accept());

    // Select reject option
    await page.getByTestId("bulk-action-select").selectOption('reject');

    // Click on bulk action button
    await page.getByTestId("bulk-action-button").click();

    await expect(page.locator('[data-cy="toast"]').first()).toContainText(`Successfully rejected 1 submission`);

    const { data: { submissions: updatedSubmissions } } = await query({
      query: gql`{
          submissions(filter: { _id: { EQ: "${firstSubmission._id}" } }) {
              _id
              status
              rejected_by
          }
      }
    `,
  });

  expect(updatedSubmissions).toEqual([{ _id: firstSubmission._id, status: 'rejected', rejected_by: userId }]);

  // Hidden from the queue until asked for.
  await expect(page.getByTestId(`select-submission-${firstSubmission._id}`)).toHaveCount(0);
  });

});
