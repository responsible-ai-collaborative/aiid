import { expect, it, jest } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { ObjectId } from "mongodb";
import axios from 'axios';
import { getCollection, makeRequest, mockAnonymousSession, mockSession, seedFixture, startTestServer } from "./utils";
import { clearBuildStatusCache, nextCronTime } from "../editorConsole/siteBuild";
import { backAndForth } from "../editorConsole/activity";
import { normalizeTitle, normalizeUrl } from "../editorConsole/duplicates";
import { clearGenerativeCoversCache, MANIFEST_URL } from "../editorConsole/generativeCovers";

const DAY = 24 * 60 * 60 * 1000;

const NOW = Date.now();

const ago = (days: number) => new Date(NOW - days * DAY);

// An id saved at the given time, unique even when two are saved in the same second.
const oid = (date: Date) => new ObjectId(Math.floor(date.getTime() / 1000).toString(16).padStart(8, '0') + new ObjectId().toHexString().slice(8));

const unix = (date: string) => Math.floor(new Date(date).getTime() / 1000);

const incident = (incident_id: number, extra: Record<string, unknown> = {}) => ({
    incident_id,
    title: `Incident ${incident_id}`,
    description: `Description of incident ${incident_id}`,
    // A different date for each, so incidents only look alike where a test means them to.
    date: new Date(Date.UTC(2024, 0, incident_id)).toISOString().slice(0, 10),
    reports: [incident_id],
    editors: [],
    'Alleged deployer of AI system': ['acme'],
    'Alleged developer of AI system': ['acme'],
    'Alleged harmed or nearly harmed parties': ['people'],
    implicated_systems: [],
    editor_notes: '',
    nlp_similar_incidents: [],
    editor_similar_incidents: [],
    editor_dissimilar_incidents: [],
    flagged_dissimilar_incidents: [],
    created_at: new Date('2024-01-01'),
    date_modified: new Date('2024-01-01'),
    ...extra,
});

const report = (report_number: number, extra: Record<string, unknown> = {}) => ({
    report_number,
    title: `A report title that is long enough number ${report_number}`,
    url: `https://example.com/story-${report_number}`,
    source_domain: 'example.com',
    image_url: `https://example.com/${report_number}.jpg`,
    cloudinary_id: `reports/example.com/${report_number}.jpg`,
    text: 'Some text',
    plain_text: 'Some text',
    date_published: '2024-01-01',
    date_submitted: '2024-01-02',
    date_downloaded: '2024-01-02',
    date_modified: '2024-01-02',
    epoch_date_published: unix('2024-01-01'),
    epoch_date_submitted: unix('2024-01-02'),
    language: 'en',
    authors: ['Author'],
    submitters: ['Submitter'],
    is_incident_report: true,
    tags: [],
    ...extra,
});

const USERS = [
    { userId: 'editor1', roles: ['incident_editor'], first_name: 'Edie', last_name: 'Tor' },
    { userId: 'editor2', roles: ['incident_editor'], first_name: 'Ed', last_name: 'Two' },
    { userId: 'subscriber1', roles: ['subscriber'], first_name: 'Sub', last_name: 'Scriber' },
    { userId: 'subA', roles: ['subscriber'], first_name: 'Sam', last_name: 'Ple' },
];

type Seeds = Record<string, Record<string, Record<string, unknown>[]>>;

/** Seeds every collection the console reads, so data left by other test files can't leak in. */
const seed = async (overrides: Seeds = {}) => {

    const base: Seeds = {
        aiidprod: { incidents: [], reports: [], entities: [{ entity_id: 'acme', name: 'Acme' }, { entity_id: 'people', name: 'People' }], classifications: [], duplicates: [], submissions: [] },
        history: { incidents: [], reports: [], incident_operations: [] },
        customData: { users: USERS, subscriptions: [], notifications: [], duplicate_dismissals: [], submitter_marks: [] },
        translations: { incidents: [], reports: [] },
    };

    const merged: Seeds = {};

    for (const database of Object.keys(base)) {

        merged[database] = { ...base[database], ...(overrides[database] || {}) };
    }

    await seedFixture(merged);
}

describe('Editor console', () => {

    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const request = async (query: string, variables?: Record<string, unknown>) => makeRequest(url, { query, variables });

    describe('permissions', () => {

        const QUERY = `{ editorIncompleteIncidents { total } }`;

        it('refuses anonymous users and users who are not editors', async () => {

            await seed();

            mockAnonymousSession();

            expect((await request(QUERY)).body.errors).toBeDefined();

            mockSession('subscriber1');

            const response = await request(QUERY);

            expect(response.body.errors[0].message).toBe('not authorized');

            const mutation = await request(`mutation { editorDismissDuplicateCandidate(kind: "incidents", a: 1, b: 2) { ok } }`);

            expect(mutation.body.errors[0].message).toBe('not authorized');
        });

        it('lets editors in', async () => {

            await seed();

            mockSession('editor1');

            const response = await request(QUERY);

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorIncompleteIncidents.total).toBe(0);
        });
    });

    describe('incomplete records', () => {

        const INCIDENTS = `
            query ($gaps: [String!]) {
                editorIncompleteIncidents(gaps: $gaps) { total counts { gap count } incidents { incident_id gaps report_count } }
            }
        `;

        const REPORTS = `
            query ($gaps: [String!]) {
                editorIncompleteReports(gaps: $gaps) { total counts { gap count } reports { report_number gaps incident_ids } }
            }
        `;

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1, 2] }),
                        incident(2, { description: '  ', reports: [3], 'Alleged harmed or nearly harmed parties': [], editor_notes: 'todo: check date', date: '' }),
                        incident(3, { reports: [4, 5], 'Alleged deployer of AI system': [] }),
                        // A duplicate is left out even though it has gaps.
                        incident(4, { description: '', reports: [6] }),
                    ],
                    reports: [
                        report(1), report(2),
                        report(3, { image_url: '', cloudinary_id: '', text: '', plain_text: '', language: '', authors: [] }),
                        report(4, { image_url: '', cloudinary_id: 'reports/' }), report(5, { image_url: null, cloudinary_id: null, date_published: null }),
                        report(6),
                        // A variant: no title. Never listed.
                        report(7, { title: '', image_url: '', authors: [] }),
                    ],
                    classifications: [{ namespace: 'CSETv1', incidents: [1], reports: [], attributes: [], publish: true }],
                    duplicates: [{ duplicate_incident_number: 4, true_incident_number: 1 }],
                },
            });

            mockSession('editor1');
        });

        it('lists incidents with their gaps and counts each gap', async () => {

            const response = await request(INCIDENTS);

            expect(response.body.errors).toBeUndefined();

            const { total, counts, incidents } = response.body.data.editorIncompleteIncidents;

            expect(incidents).toEqual([
                { incident_id: 3, report_count: 2, gaps: ['deployer', 'image', 'classifications'] },
                { incident_id: 2, report_count: 1, gaps: ['description', 'harmed', 'date', 'image', 'single_report', 'classifications', 'todo'] },
            ]);

            expect(total).toBe(2);

            expect(Object.fromEntries(counts.map(({ gap, count }: { gap: string, count: number }) => [gap, count]))).toMatchObject({
                description: 1, deployer: 1, developer: 0, harmed: 1, date: 1, image: 2, single_report: 1, classifications: 2, todo: 1,
            });
        });

        it('filters to incidents that have all the requested gaps', async () => {

            const response = await request(INCIDENTS, { gaps: ['image', 'single_report'] });

            expect(response.body.data.editorIncompleteIncidents.incidents.map((i: { incident_id: number }) => i.incident_id)).toEqual([2]);

            const unknown = await request(INCIDENTS, { gaps: ['nonsense'] });

            expect(unknown.body.errors[0].message).toBe('Unknown gaps: nonsense');
        });

        it('lists reports with their gaps, leaving out variants', async () => {

            const response = await request(REPORTS);

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorIncompleteReports.reports).toEqual([
                { report_number: 5, gaps: ['image', 'date_published'], incident_ids: [3] },
                { report_number: 4, gaps: ['image'], incident_ids: [3] },
                { report_number: 3, gaps: ['image', 'text', 'language', 'authors'], incident_ids: [2] },
            ]);

            const filtered = await request(REPORTS, { gaps: ['text'] });

            expect(filtered.body.data.editorIncompleteReports.total).toBe(1);
        });

        it('sorts every matching record before paging', async () => {

            const SORTED_REPORTS = `
                query ($sort: String, $desc: Boolean, $limit: Int) {
                    editorIncompleteReports(sort: $sort, desc: $desc, limit: $limit) { total reports { report_number } }
                }
            `;

            const SORTED_INCIDENTS = `
                query ($sort: String, $desc: Boolean) {
                    editorIncompleteIncidents(sort: $sort, desc: $desc) { incidents { incident_id } }
                }
            `;

            const numbers = async (variables: Record<string, unknown>) =>
                (await request(SORTED_REPORTS, variables)).body.data.editorIncompleteReports.reports.map((r: { report_number: number }) => r.report_number);

            expect(await numbers({ sort: 'report_number' })).toEqual([3, 4, 5]);

            expect(await numbers({ sort: 'report_number', desc: true, limit: 1 })).toEqual([5]);

            // By the number of gaps: 3 has four, 5 two and 4 one.
            expect(await numbers({ sort: 'gaps', desc: true })).toEqual([3, 5, 4]);

            const incidents = await request(SORTED_INCIDENTS, { sort: 'report_count' });

            expect(incidents.body.data.editorIncompleteIncidents.incidents.map((i: { incident_id: number }) => i.incident_id)).toEqual([2, 3]);

            const unknown = await request(SORTED_REPORTS, { sort: 'nonsense' });

            expect(unknown.body.errors[0].message).toBe('Unknown sort: nonsense');
        });
    });

    describe('integrity checks', () => {

        const CHECKS = `{ editorIntegrityChecks { check count repair_all items { key detail incident_id incident_ids report_number report_numbers entity_id suggested_incident_id actions } } }`;

        const REPAIR = `
            mutation ($check: String!, $key: String!, $action: String) {
                editorRepairIntegrityIssue(check: $check, key: $key, action: $action) { ok repaired message }
            }
        `;

        const classificationId = new ObjectId();

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1, 99, 13, 14, 15] }),
                        incident(2, { reports: [2], 'Alleged deployer of AI system': ['ghost-company'], editor_similar_incidents: [404], nlp_similar_incidents: [{ incident_id: 405, similarity: 0.9 }] }),
                        incident(3, { reports: [3] }),
                        incident(5, { reports: [5, 6] }),
                        incident(7, { reports: [7] }),
                        incident(8, { reports: [8] }),
                    ],
                    reports: [
                        report(1), report(2), report(3), report(5), report(6), report(7), report(8),
                        // Linked nowhere: 10 was in incident 3, 11 has no known incident, 12 is an issue report.
                        report(10), report(11), report(12, { is_incident_report: false }),
                        report(13, { epoch_date_published: NaN }),
                        report(14, { epoch_date_submitted: unix('2024-01-02') + 3 * DAY / 1000 }),
                        // A few hours off, as from a local time zone, is fine.
                        report(15, { epoch_date_published: unix('2024-01-01') + 5 * 3600 }),
                    ],
                    classifications: [{ _id: classificationId, namespace: 'GMF', incidents: [1, 77], reports: [88], attributes: [], publish: true }],
                    duplicates: [
                        // 5's reports aren't all in 3, and 7 points at 5, which is itself a duplicate.
                        { duplicate_incident_number: 5, true_incident_number: 3 },
                        { duplicate_incident_number: 7, true_incident_number: 5 },
                        { duplicate_incident_number: 8, true_incident_number: 600 },
                    ],
                },
                history: {
                    incidents: [
                        { _id: oid(ago(10)), incident_id: 3, reports: [3, 10], modifiedBy: 'editor1' },
                        { _id: oid(ago(5)), incident_id: 3, reports: [3], modifiedBy: 'editor1' },
                    ],
                },
                translations: {
                    incidents: [{ incident_id: 1, language: 'es', title: 'T', description: 'D' }, { incident_id: 300, language: 'es', title: 'T', description: 'D' }],
                    reports: [{ report_number: 1, language: 'fr', title: 'T', text: 'X' }, { report_number: 301, language: 'fr', title: 'T', text: 'X' }],
                },
            });

            mockSession('editor1');
        });

        const checks = async () => {

            const response = await request(CHECKS);

            expect(response.body.errors).toBeUndefined();

            return Object.fromEntries(response.body.data.editorIntegrityChecks.map((check: { check: string }) => [check.check, check]));
        }

        it('finds each kind of problem', async () => {

            const found = await checks();

            expect(found.orphaned_report.items).toEqual([
                expect.objectContaining({ key: '10', report_number: 10, suggested_incident_id: 3, actions: ['relink', 'issue_report'] }),
                expect.objectContaining({ key: '11', report_number: 11, suggested_incident_id: null, actions: ['issue_report'] }),
            ]);

            expect(found.missing_report.items).toEqual([expect.objectContaining({ key: '1', report_numbers: [99], actions: ['remove'] })]);

            expect(found.missing_entity.items).toEqual([expect.objectContaining({ key: 'ghost-company', incident_ids: [2], detail: 'Alleged deployer of AI system' })]);

            expect(found.missing_classification_target.items).toEqual([expect.objectContaining({ key: classificationId.toHexString(), incident_ids: [77], report_numbers: [88], detail: 'GMF' })]);

            expect(found.unmerged_duplicate.items).toEqual([
                expect.objectContaining({ key: '5', detail: 'reports_not_moved', report_numbers: [5, 6], suggested_incident_id: 3, actions: ['link'] }),
                expect.objectContaining({ key: '7', detail: 'chain', suggested_incident_id: 3, actions: ['retarget'] }),
                expect.objectContaining({ key: '8', detail: 'target_missing', actions: [] }),
            ]);

            expect(found.epoch_mismatch.items.map((item: { key: string }) => item.key)).toEqual(['13', '14']);

            expect(found.orphaned_translation.items.map((item: { key: string }) => item.key)).toEqual(['incidents:300', 'reports:301']);

            expect(found.missing_similar_incident.items).toEqual([expect.objectContaining({ key: '2', incident_ids: [404, 405] })]);

            expect(found.missing_report.repair_all).toBe(true);

            expect(found.orphaned_report.repair_all).toBe(false);
        });

        it('repairs problems one at a time, recording incident history', async () => {

            const relink = await request(REPAIR, { check: 'orphaned_report', key: '10' });

            expect(relink.body.data.editorRepairIntegrityIssue).toEqual({ ok: true, repaired: 1, message: null });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 3 }))!.reports).toEqual([3, 10]);

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: 3, modifiedBy: 'editor1' })).toBe(3);

            await request(REPAIR, { check: 'orphaned_report', key: '11', action: 'issue_report' });

            expect((await getCollection('aiidprod', 'reports').findOne({ report_number: 11 }))!.is_incident_report).toBe(false);

            await request(REPAIR, { check: 'missing_entity', key: 'ghost-company', action: 'create' });

            expect(await getCollection('aiidprod', 'entities').findOne({ entity_id: 'ghost-company' })).toMatchObject({ name: 'Ghost Company' });

            await request(REPAIR, { check: 'unmerged_duplicate', key: '5' });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 3 }))!.reports).toEqual([3, 10, 5, 6]);

            await request(REPAIR, { check: 'unmerged_duplicate', key: '7' });

            expect(await getCollection('aiidprod', 'duplicates').findOne({ duplicate_incident_number: 7 })).toMatchObject({ true_incident_number: 3 });

            const after = await checks();

            expect(after.orphaned_report.count).toBe(0);

            expect(after.missing_entity.count).toBe(0);

            // 7 now points at 3 directly, but its report still has to be moved.
            expect(after.unmerged_duplicate.items.map((item: { key: string, detail: string }) => [item.key, item.detail])).toEqual([['7', 'reports_not_moved'], ['8', 'target_missing']]);
        });

        it('removes a missing entity from its incidents', async () => {

            await request(REPAIR, { check: 'missing_entity', key: 'ghost-company', action: 'remove' });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 2 }))!['Alleged deployer of AI system']).toEqual([]);
        });

        it('repairs every problem of a check at once when the repair is unambiguous', async () => {

            for (const check of ['missing_report', 'missing_classification_target', 'epoch_mismatch', 'orphaned_translation', 'missing_similar_incident']) {

                const response = await request(REPAIR, { check, key: '*' });

                expect(response.body.errors).toBeUndefined();
            }

            const after = await checks();

            for (const check of ['missing_report', 'missing_classification_target', 'epoch_mismatch', 'orphaned_translation', 'missing_similar_incident']) {

                expect(after[check].count).toBe(0);
            }

            expect((await getCollection('aiidprod', 'reports').findOne({ report_number: 13 }))!.epoch_date_published).toBe(unix('2024-01-01'));

            expect(await getCollection('aiidprod', 'classifications').findOne({ _id: classificationId })).toMatchObject({ incidents: [1], reports: [] });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 2 }))).toMatchObject({ editor_similar_incidents: [], nlp_similar_incidents: [] });

            expect(await getCollection('translations', 'incidents').countDocuments({})).toBe(1);

            const refused = await request(REPAIR, { check: 'orphaned_report', key: '*' });

            expect(refused.body.errors[0].message).toBe('orphaned_report problems must be repaired one at a time');
        });

        it('does nothing when the problem is already gone', async () => {

            const response = await request(REPAIR, { check: 'missing_report', key: '3' });

            expect(response.body.data.editorRepairIntegrityIssue).toEqual({ ok: true, repaired: 0, message: 'Nothing to repair: the problem is no longer there' });
        });
    });

    describe('possible duplicates', () => {

        const CANDIDATES = `
            query ($kind: String!, $threshold: Float) {
                editorDuplicateCandidates(kind: $kind, threshold: $threshold) {
                    total
                    candidates { key kind reasons similarity a { incident_id report_number incident_ids } b { incident_id report_number incident_ids } }
                }
            }
        `;

        const DISMISS = `mutation ($kind: String!, $a: Int!, $b: Int!) { editorDismissDuplicateCandidate(kind: $kind, a: $a, b: $b) { ok } }`;

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1], nlp_similar_incidents: [{ incident_id: 2, similarity: 0.97 }, { incident_id: 3, similarity: 0.5 }] }),
                        incident(2, { reports: [2] }),
                        incident(3, { reports: [3], date: '2023-05-05' }),
                        incident(4, { reports: [4], date: '2023-05-05' }),
                        incident(5, { reports: [5], nlp_similar_incidents: [{ incident_id: 6, similarity: 0.99 }], editor_dissimilar_incidents: [6] }),
                        incident(6, { reports: [6] }),
                        incident(7, { reports: [7], nlp_similar_incidents: [{ incident_id: 1, similarity: 0.99 }] }),
                        // Deliberately linked in two incidents: not a reason.
                        incident(8, { reports: [8, 1] }),
                    ],
                    reports: [
                        report(1),
                        report(2, { url: 'https://www.example.com/story-1/?utm_source=x' }),
                        report(3), report(4), report(5), report(6), report(7),
                        report(8, { title: 'A report title that is long enough number 3' }),
                        report(9, { title: '', url: '' }),
                    ],
                    duplicates: [{ duplicate_incident_number: 7, true_incident_number: 1 }],
                },
            });

            mockSession('editor1');
        });

        it('pairs similar incidents and leaves out declined, dismissed and recorded pairs', async () => {

            const response = await request(CANDIDATES, { kind: 'incidents' });

            expect(response.body.errors).toBeUndefined();

            const { candidates } = response.body.data.editorDuplicateCandidates;

            expect(candidates[0]).toMatchObject({ key: '1-2', reasons: ['similar_text', 'shared_url'] });

            const keys = candidates.map((c: { key: string }) => c.key);

            expect(keys).toContain('3-4');

            expect(keys).not.toContain('5-6');

            expect(keys).not.toContain('1-7');

            expect(candidates[0].similarity).toBe(0.97);

            await request(DISMISS, { kind: 'incidents', a: 2, b: 1 });

            const after = await request(CANDIDATES, { kind: 'incidents' });

            expect(after.body.data.editorDuplicateCandidates.candidates.map((c: { key: string }) => c.key)).not.toContain('1-2');

            expect(await getCollection('customData', 'duplicate_dismissals').findOne({ pair: [1, 2] })).toMatchObject({ kind: 'incidents', dismissed_by: 'editor1' });
        });

        it('pairs reports with the same address or title', async () => {

            const response = await request(CANDIDATES, { kind: 'reports' });

            expect(response.body.errors).toBeUndefined();

            const byKey = Object.fromEntries(response.body.data.editorDuplicateCandidates.candidates.map((c: { key: string, reasons: string[] }) => [c.key, c.reasons]));

            expect(byKey).toEqual({ '1-2': ['same_url'], '3-8': ['same_title'] });
        });

        it('normalizes addresses and titles', () => {

            expect(normalizeUrl('https://WWW.Example.com/a/b/?utm_medium=x&id=3#top')).toBe('example.com/a/b?id=3');

            expect(normalizeTitle('Short')).toBeNull();

            expect(normalizeTitle('  "A Fairly Long Title About Something!"  ')).toBe('a fairly long title about something');
        });
    });

    describe('merging and splitting', () => {

        const PREVIEW = `
            query ($d: Int!, $t: Int!) {
                editorMergePreview(duplicate_incident_id: $d, true_incident_id: $t) {
                    reports_to_add entities_to_add { field entity_ids } classifications_to_move classifications_kept subscriptions_to_move redirects_to_update problems
                }
            }
        `;

        const MERGE = `
            mutation ($d: Int!, $t: Int!, $combine: Boolean) {
                editorMergeIncidents(duplicate_incident_id: $d, true_incident_id: $t, combine_entities: $combine) { ok operation_id incident_id }
            }
        `;

        const SPLIT = `
            mutation ($id: Int!, $reports: [Int!]!, $title: String!, $description: String, $date: String) {
                editorSplitIncident(incident_id: $id, report_numbers: $reports, title: $title, description: $description, date: $date) { ok operation_id incident_id }
            }
        `;

        const OPERATIONS = `{ editorIncidentOperations { operation_id type status incident_id other_incident_id report_numbers created_by_name undo_blocked_by } }`;

        const UNDO = `mutation ($id: String!) { editorUndoIncidentOperation(operation_id: $id) { ok } }`;

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1, 2], editors: ['editor2'] }),
                        incident(2, { reports: [3, 1], 'Alleged deployer of AI system': ['acme', 'other-co'] }),
                        incident(3, { reports: [4, 5, 6] }),
                    ],
                    reports: [report(1), report(2), report(3), report(4), report(5, { date_published: '2023-02-03' }), report(6, { date_published: '2023-01-20' })],
                    classifications: [
                        { namespace: 'CSETv1', incidents: [1], reports: [], attributes: [], publish: true },
                        { namespace: 'CSETv1', incidents: [2], reports: [], attributes: [], publish: true },
                        { namespace: 'GMF', incidents: [2], reports: [], attributes: [], publish: true },
                    ],
                    duplicates: [{ duplicate_incident_number: 9, true_incident_number: 2 }],
                },
                customData: {
                    users: USERS,
                    subscriptions: [
                        { type: 'incident', incident_id: 2, userId: 'subscriber1' },
                        { type: 'incident', incident_id: 2, userId: 'subA' },
                        { type: 'incident', incident_id: 1, userId: 'subA' },
                    ],
                },
            });

            mockSession('editor1');
        });

        it('previews a merge', async () => {

            const response = await request(PREVIEW, { d: 2, t: 1 });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorMergePreview).toEqual({
                reports_to_add: [3],
                entities_to_add: [{ field: 'Alleged deployer of AI system', entity_ids: ['other-co'] }],
                classifications_to_move: ['GMF'],
                classifications_kept: ['CSETv1'],
                subscriptions_to_move: 1,
                redirects_to_update: 1,
                problems: [],
            });

            const same = await request(PREVIEW, { d: 1, t: 1 });

            expect(same.body.data.editorMergePreview.problems).toContain('same_incident');
        });

        it('merges, then undoes the merge', async () => {

            const response = await request(MERGE, { d: 2, t: 1 });

            expect(response.body.errors).toBeUndefined();

            const { operation_id } = response.body.data.editorMergeIncidents;

            const target = (await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 }))!;

            expect(target.reports).toEqual([1, 2, 3]);

            expect(target['Alleged deployer of AI system']).toEqual(['acme', 'other-co']);

            expect(target.editors).toEqual(['editor2', 'editor1']);

            expect(await getCollection('aiidprod', 'duplicates').findOne({ duplicate_incident_number: 2 })).toMatchObject({ true_incident_number: 1 });

            // 9 pointed at 2, so it now points at 1.
            expect(await getCollection('aiidprod', 'duplicates').findOne({ duplicate_incident_number: 9 })).toMatchObject({ true_incident_number: 1 });

            expect(await getCollection('aiidprod', 'classifications').findOne({ namespace: 'GMF' })).toMatchObject({ incidents: [1] });

            expect(await getCollection('aiidprod', 'classifications').countDocuments({ namespace: 'CSETv1', incidents: 2 })).toBe(1);

            expect(await getCollection('customData', 'subscriptions').countDocuments({ incident_id: 1 })).toBe(2);

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: 1, modifiedBy: 'editor1' })).toBe(1);

            const operations = await request(OPERATIONS);

            expect(operations.body.data.editorIncidentOperations).toEqual([
                { operation_id, type: 'merge', status: 'done', incident_id: 1, other_incident_id: 2, report_numbers: [3], created_by_name: 'Edie Tor', undo_blocked_by: null },
            ]);

            const undo = await request(UNDO, { id: operation_id });

            expect(undo.body.errors).toBeUndefined();

            const restored = (await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 }))!;

            expect(restored).toMatchObject({ reports: [1, 2], 'Alleged deployer of AI system': ['acme'], editors: ['editor2'] });

            expect(await getCollection('aiidprod', 'duplicates').countDocuments({ duplicate_incident_number: 2 })).toBe(0);

            expect(await getCollection('aiidprod', 'duplicates').findOne({ duplicate_incident_number: 9 })).toMatchObject({ true_incident_number: 2 });

            expect(await getCollection('aiidprod', 'classifications').findOne({ namespace: 'GMF' })).toMatchObject({ incidents: [2] });

            expect(await getCollection('customData', 'subscriptions').countDocuments({ incident_id: 2 })).toBe(2);

            const again = await request(UNDO, { id: operation_id });

            expect(again.body.errors[0].message).toBe('Cannot undo: already_undone');
        });

        it('refuses to undo a merge once the incident was edited', async () => {

            const { operation_id } = (await request(MERGE, { d: 2, t: 1, combine: false })).body.data.editorMergeIncidents;

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 }))!['Alleged deployer of AI system']).toEqual(['acme']);

            await getCollection('aiidprod', 'incidents').updateOne({ incident_id: 1 }, { $push: { reports: 6 } } as any);

            const undo = await request(UNDO, { id: operation_id });

            expect(undo.body.errors[0].message).toBe('Cannot undo: changed_since');
        });

        it('refuses to merge an incident that is already a duplicate', async () => {

            await request(MERGE, { d: 2, t: 1 });

            const again = await request(MERGE, { d: 2, t: 3 });

            expect(again.body.errors[0].message).toBe('Cannot merge: already_duplicate');
        });

        it('splits reports into a new incident, then undoes the split', async () => {

            const response = await request(SPLIT, { id: 3, reports: [5, 6], title: '  A separate incident ', description: 'What happened' });

            expect(response.body.errors).toBeUndefined();

            const { operation_id, incident_id } = response.body.data.editorSplitIncident;

            // After the highest number in use, the duplicate record 9.
            expect(incident_id).toBe(10);

            expect(await getCollection('aiidprod', 'incidents').findOne({ incident_id: 10 })).toMatchObject({
                title: 'A separate incident',
                description: 'What happened',
                date: '2023-01-20',
                reports: [5, 6],
                editors: ['editor1'],
                editor_notes: 'Split from incident 3',
                'Alleged deployer of AI system': ['acme'],
            });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 3 }))!.reports).toEqual([4]);

            expect(await getCollection('customData', 'notifications').countDocuments({ incident_id: 10, processed: false })).toBeGreaterThan(0);

            const undo = await request(UNDO, { id: operation_id });

            expect(undo.body.errors).toBeUndefined();

            expect(await getCollection('aiidprod', 'incidents').countDocuments({ incident_id: 10 })).toBe(0);

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 3 }))!.reports).toEqual([4, 5, 6]);

            expect(await getCollection('customData', 'notifications').countDocuments({ incident_id: 10, processed: false })).toBe(0);
        });

        it('gives a split incident a number no duplicate record already uses', async () => {

            await getCollection('aiidprod', 'duplicates').insertOne({ duplicate_incident_number: 12, true_incident_number: 1 });

            const response = await request(SPLIT, { id: 3, reports: [6], title: 'T' });

            expect(response.body.data.editorSplitIncident.incident_id).toBe(13);
        });

        it('refuses splits that would empty the incident or move foreign reports', async () => {

            const all = await request(SPLIT, { id: 3, reports: [4, 5, 6], title: 'T' });

            expect(all.body.errors[0].message).toBe('At least one report must stay in the incident');

            const foreign = await request(SPLIT, { id: 3, reports: [1], title: 'T' });

            expect(foreign.body.errors[0].message).toBe('Only reports of incident 3 can be moved');

            const untitled = await request(SPLIT, { id: 3, reports: [5], title: ' ' });

            expect(untitled.body.errors[0].message).toBe('The new incident needs a title');
        });
    });

    describe('flagged content', () => {

        const FLAGGED = `{
            editorFlaggedContent {
                reports { report_number title incident_ids }
                similarity { incident_id title other_incident_id other_title }
            }
        }`;

        const CLEAR = `mutation ($n: Int!) { editorClearReportFlag(report_number: $n) { ok message } }`;

        const RESOLVE = `
            mutation ($id: Int!, $other: Int!, $dissimilar: Boolean!) {
                editorResolveSimilarityFlag(incident_id: $id, other_incident_id: $other, dissimilar: $dissimilar) { ok message }
            }
        `;

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1, 2], flagged_dissimilar_incidents: [2, 3], editor_similar_incidents: [2] }),
                        incident(2, { reports: [3] }),
                        incident(3, { reports: [4] }),
                        // A duplicate's flags are left out: its page redirects.
                        incident(4, { reports: [5], flagged_dissimilar_incidents: [1] }),
                    ],
                    reports: [report(1, { flag: true }), report(2, { flag: false }), report(3), report(4, { flag: true }), report(5)],
                    duplicates: [{ duplicate_incident_number: 4, true_incident_number: 3 }],
                },
            });

            mockSession('editor1');
        });

        it('lists flagged reports and similarity flags', async () => {

            const response = await request(FLAGGED);

            expect(response.body.errors).toBeUndefined();

            const { reports, similarity } = response.body.data.editorFlaggedContent;

            expect(reports).toEqual([
                { report_number: 4, title: report(4).title, incident_ids: [3] },
                { report_number: 1, title: report(1).title, incident_ids: [1] },
            ]);

            expect(similarity).toEqual([
                { incident_id: 1, title: 'Incident 1', other_incident_id: 2, other_title: 'Incident 2' },
                { incident_id: 1, title: 'Incident 1', other_incident_id: 3, other_title: 'Incident 3' },
            ]);
        });

        it('clears a report flag with a history entry', async () => {

            const response = await request(CLEAR, { n: 1 });

            expect(response.body.data.editorClearReportFlag).toEqual({ ok: true, message: null });

            expect((await getCollection('aiidprod', 'reports').findOne({ report_number: 1 }))!.flag).toBe(false);

            expect(await getCollection('history', 'reports').countDocuments({ report_number: 1, modifiedBy: 'editor1', flag: false })).toBe(1);

            const again = await request(CLEAR, { n: 1 });

            expect(again.body.data.editorClearReportFlag.message).toBe('not_flagged');

            const missing = await request(CLEAR, { n: 99 });

            expect(missing.body.errors[0].message).toBe('Report 99 not found');
        });

        it('takes an incident off the similar incidents, or keeps it, and drops the flag', async () => {

            await request(RESOLVE, { id: 1, other: 2, dissimilar: true });

            expect(await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 })).toMatchObject({
                flagged_dissimilar_incidents: [3],
                editor_similar_incidents: [],
                editor_dissimilar_incidents: [2],
            });

            await request(RESOLVE, { id: 1, other: 3, dissimilar: false });

            expect(await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 })).toMatchObject({
                flagged_dissimilar_incidents: [],
                editor_dissimilar_incidents: [2],
            });

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: 1, modifiedBy: 'editor1' })).toBe(2);

            const none = await request(FLAGGED);

            expect(none.body.data.editorFlaggedContent.similarity).toEqual([]);
        });

        it('is only for editors', async () => {

            mockSession('subscriber1');

            expect((await request(CLEAR, { n: 1 })).body.errors[0].message).toBe('not authorized');

            expect((await request(FLAGGED)).body.errors[0].message).toBe('not authorized');
        });
    });

    describe('merging duplicate reports', () => {

        const PREVIEW = `
            query ($a: Int!, $b: Int!) {
                editorReportMergePreview(report_number: $a, other_report_number: $b) {
                    a { report_number text_length incident_ids classifications translations fields { field value } }
                    b { report_number text_length incident_ids classifications translations fields { field value } }
                    conflicts problems
                }
            }
        `;

        const MERGE = `
            mutation ($keep: Int!, $discard: Int!, $take: [String!]!) {
                editorMergeReports(keep_report_number: $keep, discard_report_number: $discard, take_from_discarded: $take) { ok operation_id }
            }
        `;

        const OPERATIONS = `{ editorIncidentOperations { operation_id type status incident_id report_number other_report_number incident_ids report_numbers undo_blocked_by } }`;

        const UNDO = `mutation ($id: String!) { editorUndoIncidentOperation(operation_id: $id) { ok } }`;

        const LONG = 'A much longer text about what happened, with the details the other copy lacks.';

        const translation = (report_number: number, language: string) => ({
            report_number, language, title: `Title ${report_number} ${language}`, text: 'Texto', plain_text: 'Texto',
        });

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1, 5] }),
                        incident(2, { reports: [2] }),
                        // Has both: the kept report stays once.
                        incident(3, { reports: [1, 2] }),
                    ],
                    reports: [
                        report(1, { text: 'Short', plain_text: 'Short', image_url: '' }),
                        report(2, { title: 'The other title', text: LONG, plain_text: LONG, date_published: '2023-12-31' }),
                        report(5),
                    ],
                    classifications: [{ namespace: 'CSETv1', incidents: [], reports: [2], attributes: [], publish: true }],
                },
                translations: {
                    incidents: [],
                    reports: [translation(1, 'es'), translation(2, 'es'), translation(2, 'fr')],
                },
            });

            mockSession('editor1');
        });

        const field = (side: { fields: { field: string, value: string | null }[] }, name: string) =>
            side.fields.find((f) => f.field === name)?.value;

        it('compares two reports field by field', async () => {

            const response = await request(PREVIEW, { a: 1, b: 2 });

            expect(response.body.errors).toBeUndefined();

            const { a, b, conflicts, problems } = response.body.data.editorReportMergePreview;

            expect(a).toMatchObject({ report_number: 1, text_length: 5, incident_ids: [1, 3], classifications: [], translations: ['es'] });

            expect(b).toMatchObject({ report_number: 2, text_length: LONG.length, incident_ids: [2, 3], classifications: ['CSETv1'], translations: ['es', 'fr'] });

            expect(field(a, 'title')).toBe(report(1).title);

            expect(field(b, 'title')).toBe('The other title');

            expect(field(a, 'image_url')).toBeNull();

            expect(field(b, 'date_published')).toBe('2023-12-31');

            expect(field(a, 'authors')).toBe('Author');

            expect(conflicts).toEqual([]);

            expect(problems).toEqual([]);

            const same = await request(PREVIEW, { a: 1, b: 1 });

            expect(same.body.data.editorReportMergePreview.problems).toContain('same_report');
        });

        it('refuses reports classified in the same taxonomy', async () => {

            await getCollection('aiidprod', 'classifications').insertOne({ namespace: 'CSETv1', incidents: [], reports: [1], attributes: [], publish: true });

            const preview = await request(PREVIEW, { a: 1, b: 2 });

            expect(preview.body.data.editorReportMergePreview).toMatchObject({ conflicts: ['CSETv1'], problems: ['classification_conflict'] });

            const merge = await request(MERGE, { keep: 1, discard: 2, take: [] });

            expect(merge.body.errors[0].message).toBe('Cannot merge: classification_conflict');

            const unknown = await request(MERGE, { keep: 1, discard: 5, take: ['nonsense'] });

            expect(unknown.body.errors[0].message).toBe('Unknown fields: nonsense');
        });

        it('merges, taking chosen values from the deleted report, then undoes the merge', async () => {

            const response = await request(MERGE, { keep: 1, discard: 2, take: ['text', 'image_url'] });

            expect(response.body.errors).toBeUndefined();

            const { operation_id } = response.body.data.editorMergeReports;

            const reports = getCollection('aiidprod', 'reports');

            expect(await reports.countDocuments({ report_number: 2 })).toBe(0);

            expect(await reports.findOne({ report_number: 1 })).toMatchObject({
                title: report(1).title,
                text: LONG,
                plain_text: LONG,
                image_url: report(2).image_url,
                cloudinary_id: report(2).cloudinary_id,
            });

            const incidents = getCollection('aiidprod', 'incidents');

            expect((await incidents.findOne({ incident_id: 1 }))!.reports).toEqual([1, 5]);

            expect((await incidents.findOne({ incident_id: 2 }))!.reports).toEqual([1]);

            expect((await incidents.findOne({ incident_id: 3 }))!.reports).toEqual([1]);

            expect(await getCollection('aiidprod', 'classifications').findOne({ namespace: 'CSETv1' })).toMatchObject({ reports: [1] });

            // The text changed, so report 1's translations are redone; report 2's are gone.
            const translations = getCollection('translations', 'reports');

            expect(await translations.find({ report_number: 1 }, { projection: { _id: 0, language: 1, dirty: 1 } }).toArray()).toEqual([{ language: 'es', dirty: true }]);

            expect(await translations.countDocuments({ report_number: 2 })).toBe(0);

            expect(await getCollection('history', 'reports').countDocuments({ report_number: 1, modifiedBy: 'editor1' })).toBe(1);

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: { $in: [2, 3] }, modifiedBy: 'editor1' })).toBe(2);

            const operations = await request(OPERATIONS);

            expect(operations.body.data.editorIncidentOperations).toEqual([{
                operation_id, type: 'report_merge', status: 'done', incident_id: null, report_number: 1, other_report_number: 2,
                incident_ids: [1, 2, 3], report_numbers: [2], undo_blocked_by: null,
            }]);

            const undo = await request(UNDO, { id: operation_id });

            expect(undo.body.errors).toBeUndefined();

            expect(await reports.findOne({ report_number: 1 })).toMatchObject({ text: 'Short', image_url: '' });

            expect(await reports.findOne({ report_number: 2 })).toMatchObject({ title: 'The other title', text: LONG });

            expect((await incidents.findOne({ incident_id: 2 }))!.reports).toEqual([2]);

            expect((await incidents.findOne({ incident_id: 3 }))!.reports).toEqual([1, 2]);

            expect(await getCollection('aiidprod', 'classifications').findOne({ namespace: 'CSETv1' })).toMatchObject({ reports: [2] });

            expect(await translations.countDocuments({ report_number: 2 })).toBe(2);

            expect(await translations.countDocuments({ report_number: 1, dirty: true })).toBe(0);

            const again = await request(UNDO, { id: operation_id });

            expect(again.body.errors[0].message).toBe('Cannot undo: already_undone');
        });

        it('moves the deleted report\'s translations when its title and text are both kept', async () => {

            await request(MERGE, { keep: 1, discard: 2, take: ['title', 'text'] });

            const languages = await getCollection('translations', 'reports')
                .find({ report_number: 1 }, { projection: { _id: 0, language: 1, title: 1 } })
                .sort({ language: 1 })
                .toArray();

            expect(languages).toEqual([{ language: 'es', title: 'Title 2 es' }, { language: 'fr', title: 'Title 2 fr' }]);
        });

        it('refuses to undo once the kept report was edited', async () => {

            const { operation_id } = (await request(MERGE, { keep: 2, discard: 1, take: [] })).body.data.editorMergeReports;

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 }))!.reports).toEqual([2, 5]);

            await getCollection('aiidprod', 'reports').updateOne({ report_number: 2 }, { $set: { date_modified: new Date() } });

            const undo = await request(UNDO, { id: operation_id });

            expect(undo.body.errors[0].message).toBe('Cannot undo: changed_since');
        });
    });

    describe('generative covers', () => {

        const COVERS = `{ editorGenerativeCovers { generated_at covers { incident_id title status cover_url image_url } } }`;

        const USE = `mutation ($id: Int!) { editorUseGenerativeCover(incident_id: $id) { ok message } }`;

        const REMOVE = `mutation ($id: Int!) { editorRemoveGenerativeCover(incident_id: $id) { ok message } }`;

        const cover = (incident_id: number) => ({
            incident_id,
            url: `https://res.cloudinary.com/covers/image/upload/v1/generative-covers/incident-${incident_id}.png`,
            public_id: `generative-covers/incident-${incident_id}`,
            model: 'a-model',
        });

        const manifest = {
            generated_at: '2026-12-01T09:33:12Z',
            error: null,
            items: [cover(1), cover(2), cover(3), cover(4), cover(99), { incident_id: 5, url: 'http://insecure.example/x.png' }],
        };

        let get: jest.SpiedFunction<typeof axios.get>;

        beforeEach(async () => {

            clearGenerativeCoversCache();

            get = jest.spyOn(axios, 'get').mockResolvedValue({ data: manifest });

            await seed({
                aiidprod: {
                    incidents: [
                        incident(1, { reports: [1] }),
                        // A report has an image the incident hasn't taken yet.
                        incident(2, { reports: [2] }),
                        incident(3, { reports: [3], image_url: 'https://example.com/other.jpg', cloudinary_id: 'reports/example.com/other.jpg' }),
                        incident(4, { reports: [4], image_url: cover(4).url, cloudinary_id: 'reports/' + cover(4).url.slice(8) }),
                    ],
                    reports: [
                        report(1, { image_url: '', cloudinary_id: 'reports/' }),
                        report(2),
                        report(3, { image_url: '', cloudinary_id: '' }),
                        report(4, { image_url: '', cloudinary_id: '' }),
                    ],
                },
            });

            mockSession('editor1');
        });

        it('matches the gallery’s covers with their incidents', async () => {

            const response = await request(COVERS);

            expect(response.body.errors).toBeUndefined();

            expect(get).toHaveBeenCalledWith(MANIFEST_URL, expect.anything());

            const { generated_at, covers } = response.body.data.editorGenerativeCovers;

            expect(generated_at).toBe('2026-12-01T09:33:12Z');

            // Newest incident first; the cover with an insecure address is left out.
            expect(covers.map((c: { incident_id: number, status: string }) => [c.incident_id, c.status])).toEqual([
                [99, 'missing_incident'],
                [4, 'cover_in_use'],
                [3, 'has_image'],
                [2, 'report_image'],
                [1, 'needs_image'],
            ]);

            // Cached: a second look doesn't fetch the gallery again.
            await request(COVERS);

            expect(get).toHaveBeenCalledTimes(1);
        });

        it('uses a cover, with a history entry, and removes it again', async () => {

            const used = await request(USE, { id: 1 });

            expect(used.body.data.editorUseGenerativeCover).toEqual({ ok: true, message: null });

            const incidents = getCollection('aiidprod', 'incidents');

            expect(await incidents.findOne({ incident_id: 1 })).toMatchObject({
                image_url: cover(1).url,
                cloudinary_id: 'reports/res.cloudinary.com/covers/image/upload/v1/generative-covers/incident-1.png',
            });

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: 1, modifiedBy: 'editor1', image_url: cover(1).url })).toBe(1);

            const again = await request(USE, { id: 1 });

            expect(again.body.data.editorUseGenerativeCover.message).toBe('already_in_use');

            const removed = await request(REMOVE, { id: 1 });

            expect(removed.body.data.editorRemoveGenerativeCover).toEqual({ ok: true, message: null });

            expect((await incidents.findOne({ incident_id: 1 }))!.image_url).toBeUndefined();
        });

        it('refuses covers for incidents with an image, taking a report’s image instead', async () => {

            const fromReport = await request(USE, { id: 2 });

            expect(fromReport.body.data.editorUseGenerativeCover.message).toBe('has_image');

            expect(await getCollection('aiidprod', 'incidents').findOne({ incident_id: 2 })).toMatchObject({ image_url: report(2).image_url });

            const other = await request(USE, { id: 3 });

            expect(other.body.data.editorUseGenerativeCover.message).toBe('has_image');

            const notInUse = await request(REMOVE, { id: 3 });

            expect(notInUse.body.data.editorRemoveGenerativeCover.message).toBe('not_in_use');

            const none = await request(USE, { id: 7 });

            expect(none.body.errors[0].message).toBe('Incident 7 has no generative cover');
        });

        it('counts an incident’s own image in the incomplete incidents', async () => {

            const IMAGE_GAPS = `{ editorIncompleteIncidents(gaps: ["image"]) { incidents { incident_id } } }`;

            const ids = async () => (await request(IMAGE_GAPS)).body.data.editorIncompleteIncidents.incidents.map((i: { incident_id: number }) => i.incident_id).sort();

            expect(await ids()).toEqual([1]);

            await request(USE, { id: 1 });

            expect(await ids()).toEqual([]);
        });

        it('is only for editors', async () => {

            mockSession('subscriber1');

            expect((await request(USE, { id: 1 })).body.errors[0].message).toBe('not authorized');
        });
    });

    describe('activity', () => {

        const ACTIVITY = `
            query ($from: DateTime!, $to: DateTime!) {
                editorActivity(from: $from, to: $to) { userId name roles incident_edits report_edits incidents_created submissions_accepted submissions_rejected last_active }
            }
        `;

        const CHANGES = `
            query ($userId: String!, $from: DateTime!, $to: DateTime!) {
                editorChanges(userId: $userId, from: $from, to: $to) { kind collection incident_id report_number title detail }
            }
        `;

        const MOST_EDITED = `
            query ($from: DateTime!, $to: DateTime!) {
                editorMostEditedRecords(from: $from, to: $to) { collection incident_id report_number title edits editors { userId name } back_and_forth { field count } }
            }
        `;

        const SITE_CHANGES = `
            query ($since: DateTime!) {
                editorSiteChanges(since: $since) {
                    incidents { incident_id saves created editors { userId } }
                    reports { report_number incident_ids created }
                    entities { entity_id created }
                    pages
                }
            }
        `;

        const accepted = ago(0.5);

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    incidents: [incident(1, { reports: [1, 20] }), incident(10, { reports: [20], created_at: accepted })],
                    reports: [report(1), report(20, { _id: oid(accepted), created_at: accepted })],
                    entities: [{ entity_id: 'acme', name: 'Acme' }, { entity_id: 'new-co', name: 'New Co', created_at: accepted, date_modified: accepted }],
                    submissions: [{ title: 'Rejected one', status: 'rejected', rejected_at: ago(1), rejected_by: 'editor1', rejection_reason: 'Off topic' }],
                },
                history: {
                    incidents: [
                        { _id: oid(ago(30)), incident_id: 1, title: 'A', modifiedBy: 'editor1' },
                        { _id: oid(ago(2)), incident_id: 1, title: 'B', modifiedBy: 'editor1' },
                        { _id: oid(ago(1)), incident_id: 1, title: 'A', modifiedBy: 'editor1' },
                        // Accepting a submission: a new incident, and an existing incident gaining the report.
                        { _id: oid(accepted), incident_id: 10, title: 'Incident 10', modifiedBy: 'subA', promotedBy: 'editor2' },
                        { _id: oid(accepted), incident_id: 1, title: 'A', modifiedBy: 'subA', promotedBy: 'editor2' },
                    ],
                    reports: [
                        { _id: oid(ago(3)), report_number: 1, title: 'R', modifiedBy: 'editor2' },
                        { _id: oid(accepted), report_number: 20, title: 'New', modifiedBy: 'subA', promotedBy: 'editor2' },
                    ],
                },
            });

            mockSession('editor1');
        });

        const period = { from: ago(7).toISOString(), to: new Date(NOW + DAY).toISOString() };

        it('counts what each editor did in the period', async () => {

            const response = await request(ACTIVITY, period);

            expect(response.body.errors).toBeUndefined();

            const byUser = Object.fromEntries(response.body.data.editorActivity.map((row: { userId: string }) => [row.userId, row]));

            expect(Object.keys(byUser).sort()).toEqual(['editor1', 'editor2']);

            expect(byUser.editor1).toMatchObject({ name: 'Edie Tor', roles: ['incident_editor'], incident_edits: 2, report_edits: 0, incidents_created: 0, submissions_accepted: 0, submissions_rejected: 1 });

            expect(byUser.editor2).toMatchObject({ name: 'Ed Two', incident_edits: 0, report_edits: 1, incidents_created: 1, submissions_accepted: 1, submissions_rejected: 0 });

            expect(new Date(byUser.editor2.last_active).getTime()).toBeGreaterThanOrEqual(oid(accepted).getTimestamp().getTime());
        });

        it("lists one editor's changes", async () => {

            const response = await request(CHANGES, { userId: 'editor2', ...period });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorChanges).toHaveLength(3);

            expect(response.body.data.editorChanges).toEqual(expect.arrayContaining([
                expect.objectContaining({ kind: 'created', collection: 'incidents', incident_id: 10, title: 'Incident 10' }),
                expect.objectContaining({ kind: 'accepted', collection: 'reports', report_number: 20 }),
                expect.objectContaining({ kind: 'edited', collection: 'reports', report_number: 1 }),
            ]));

            const rejections = await request(CHANGES, { userId: 'editor1', ...period });

            expect(rejections.body.data.editorChanges).toContainEqual(expect.objectContaining({ kind: 'rejected', collection: 'submissions', title: 'Rejected one', detail: 'Off topic' }));
        });

        it('ranks the most edited records and spots values changed back', async () => {

            const response = await request(MOST_EDITED, period);

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorMostEditedRecords[0]).toEqual({
                collection: 'incidents',
                incident_id: 1,
                report_number: null,
                title: 'Incident 1',
                edits: 2,
                editors: [{ userId: 'editor1', name: 'Edie Tor' }],
                back_and_forth: [{ field: 'title', count: 1 }],
            });

            expect(backAndForth([{ a: 1 }, { a: 2 }, { a: 1 }, { a: 2 }], ['a'])).toEqual([{ field: 'a', count: 2 }]);
        });

        it('lists what changed since a build and the pages that will change', async () => {

            const response = await request(SITE_CHANGES, { since: ago(1.5).toISOString() });

            expect(response.body.errors).toBeUndefined();

            const { incidents, reports, entities, pages } = response.body.data.editorSiteChanges;

            expect(incidents).toEqual(expect.arrayContaining([
                { incident_id: 10, saves: 1, created: true, editors: [{ userId: 'editor2' }] },
                { incident_id: 1, saves: 2, created: false, editors: [{ userId: 'editor1' }, { userId: 'editor2' }] },
            ]));

            expect(reports).toEqual([{ report_number: 20, incident_ids: [1, 10], created: true }]);

            expect(entities).toEqual([{ entity_id: 'new-co', created: true }]);

            expect(pages).toEqual(['/cite/1/', '/cite/10/', '/entities/new-co/', '/reports/20/']);
        });

        it('rejects a period that ends before it starts', async () => {

            const response = await request(ACTIVITY, { from: period.to, to: period.from });

            expect(response.body.errors[0].message).toBe('to must be after from');
        });
    });

    describe('submitter quality', () => {

        const QUALITY = `
            query ($from: DateTime!, $to: DateTime!) {
                editorSubmitterQuality(from: $from, to: $to) {
                    key_type key name pending accepted rejected acceptance_rate duplicate_rejections rejection_reasons { reason count } mark marked_by_name can_mark
                }
            }
        `;

        const MARK = `mutation ($type: String!, $key: String!, $mark: String) { editorSetSubmitterMark(key_type: $type, key: $key, mark: $mark) { ok } }`;

        const REJECT = `mutation ($type: String!, $key: String!, $reason: String!) { editorRejectPendingSubmissions(key_type: $type, key: $key, reason: $reason) { ok count } }`;

        beforeEach(async () => {

            await seed({
                aiidprod: {
                    submissions: [
                        { title: 'P1', user: 'subA', submitters: ['Sam'] },
                        { title: 'P2', user: 'subA', submitters: ['Sam'], status: 'inReview' },
                        { title: 'R1', user: 'subA', submitters: ['Sam'], status: 'rejected', rejected_at: ago(1), rejected_by: 'editor1', rejection_reason: 'Duplicate of incident 12' },
                        { title: 'P3', submitters: ['Jane Doe'] },
                        { title: 'R2', submitters: ['jane  doe'], status: 'rejected', rejected_at: ago(2), rejected_by: 'editor1', rejection_reason: 'Spam' },
                        { title: 'P4', submitters: ['Anonymous'] },
                        { title: 'Old', submitters: ['Jane Doe'], status: 'rejected', rejected_at: ago(60), rejected_by: 'editor1', rejection_reason: 'Old' },
                    ],
                    reports: [report(1, { _id: oid(ago(1)), user: 'subA' }), report(2, { _id: oid(ago(90)), user: 'subA' })],
                },
            });

            mockSession('editor1');
        });

        const period = { from: ago(30).toISOString(), to: new Date(NOW + DAY).toISOString() };

        it('summarizes each submitter', async () => {

            const response = await request(QUALITY, period);

            expect(response.body.errors).toBeUndefined();

            const rows = response.body.data.editorSubmitterQuality;

            expect(rows).toEqual([
                { key_type: 'user', key: 'subA', name: 'Sam Ple', pending: 2, accepted: 1, rejected: 1, acceptance_rate: 0.5, duplicate_rejections: 1, rejection_reasons: [{ reason: 'Duplicate of incident 12', count: 1 }], mark: null, marked_by_name: null, can_mark: true },
                { key_type: 'name', key: 'jane doe', name: 'Jane Doe', pending: 1, accepted: 0, rejected: 1, acceptance_rate: 0, duplicate_rejections: 0, rejection_reasons: [{ reason: 'Spam', count: 1 }], mark: null, marked_by_name: null, can_mark: true },
                { key_type: 'name', key: 'anonymous', name: 'Anonymous', pending: 1, accepted: 0, rejected: 0, acceptance_rate: null, duplicate_rejections: 0, rejection_reasons: [], mark: null, marked_by_name: null, can_mark: false },
            ]);
        });

        it('marks a submitter, shows the mark to editors in the queue, and rejects their pending submissions', async () => {

            expect((await request(MARK, { type: 'name', key: 'Jane Doe', mark: 'spam' })).body.errors).toBeUndefined();

            const rows = (await request(QUALITY, period)).body.data.editorSubmitterQuality;

            expect(rows.find((row: { key: string }) => row.key === 'jane doe')).toMatchObject({ mark: 'spam', marked_by_name: 'Edie Tor' });

            const queue = await request(`{ submissions { title submitter_mark } }`);

            expect(queue.body.data.submissions.filter((s: { submitter_mark: string }) => s.submitter_mark).map((s: { title: string }) => s.title).sort()).toEqual(['Old', 'P3', 'R2']);

            mockSession('subscriber1');

            const hidden = await request(`{ submissions { title submitter_mark } }`);

            expect(hidden.body.data.submissions.every((s: { submitter_mark: string | null }) => s.submitter_mark === null)).toBe(true);

            mockSession('editor1');

            const rejected = await request(REJECT, { type: 'name', key: 'jane doe', reason: 'Spam' });

            expect(rejected.body.data.editorRejectPendingSubmissions).toEqual({ ok: true, count: 1 });

            expect(await getCollection('aiidprod', 'submissions').findOne({ title: 'P3' })).toMatchObject({ status: 'rejected', rejection_reason: 'Spam', rejected_by: 'editor1' });

            expect(await getCollection('aiidprod', 'submissions').findOne({ title: 'P4' })).not.toHaveProperty('status');

            await request(MARK, { type: 'name', key: 'jane doe', mark: null });

            expect(await getCollection('customData', 'submitter_marks').countDocuments({})).toBe(0);
        });

        it('refuses to mark anonymous submissions', async () => {

            const response = await request(MARK, { type: 'name', key: 'Anonymous', mark: 'spam' });

            expect(response.body.errors[0].message).toBe('Anonymous submissions cannot be marked');
        });
    });

    describe("what's live", () => {

        const STATUS = `{ editorSiteBuildStatus { configured workflows { environment branch in_progress next_scheduled error last_run { status conclusion url } } } }`;

        const TRIGGER = `mutation ($env: String!) { editorTriggerSiteBuild(environment: $env) { ok message } }`;

        const saved = { ...process.env };

        beforeEach(async () => {

            await seed();

            clearBuildStatusCache();

            mockSession('editor1');
        });

        afterEach(() => {

            process.env = { ...saved };
        });

        const configure = () => {

            process.env.GITHUB_OWNER = 'owner';
            process.env.GITHUB_REPO = 'repo';
            process.env.GITHUB_TOKEN = 'token';
        }

        const mockGitHub = (status: string) => jest.spyOn(axios, 'get').mockImplementation(async (url: string) => {

            if (url.includes('/runs')) {

                return { data: { workflow_runs: [{ status, conclusion: status === 'completed' ? 'success' : null, event: 'schedule', html_url: 'https://github.com/run/1', created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T01:00:00Z' }] } };
            }

            return { data: { content: Buffer.from('on:\n  schedule:\n    - cron: "9 18 */2 * *"\n').toString('base64') } };
        });

        it('says when GitHub is not configured', async () => {

            delete process.env.GITHUB_OWNER;

            const response = await request(STATUS);

            expect(response.body.data.editorSiteBuildStatus).toEqual({ configured: false, workflows: [] });
        });

        it('reports the last run and next scheduled run of each workflow', async () => {

            configure();

            mockGitHub('completed');

            const response = await request(STATUS);

            expect(response.body.errors).toBeUndefined();

            const [staging, production] = response.body.data.editorSiteBuildStatus.workflows;

            expect(staging).toMatchObject({ environment: 'staging', branch: 'staging', in_progress: false, last_run: { status: 'completed', conclusion: 'success', url: 'https://github.com/run/1' } });

            expect(production.environment).toBe('production');

            expect(new Date(production.next_scheduled).getUTCHours()).toBe(18);
        });

        it('starts a build unless one is already running', async () => {

            configure();

            mockGitHub('completed');

            const post = jest.spyOn(axios, 'post').mockResolvedValue({ status: 204 });

            const started = await request(TRIGGER, { env: 'production' });

            expect(started.body.data.editorTriggerSiteBuild).toEqual({ ok: true, message: null });

            expect(post).toHaveBeenCalledWith(
                'https://api.github.com/repos/owner/repo/actions/workflows/production.yml/dispatches',
                { ref: 'main', inputs: { 'skip-cache': true } },
                expect.anything()
            );

            jest.restoreAllMocks();

            mockSession('editor1');

            mockGitHub('in_progress');

            const busyPost = jest.spyOn(axios, 'post').mockResolvedValue({ status: 204 });

            const busy = await request(TRIGGER, { env: 'staging' });

            expect(busy.body.errors).toBeUndefined();

            expect(busy.body.data.editorTriggerSiteBuild).toEqual({ ok: false, message: 'already_running' });

            expect(busyPost).not.toHaveBeenCalled();
        });

        it('computes the next time of a cron schedule', () => {

            expect(nextCronTime('9 18 */2 * *', new Date(Date.UTC(2026, 11, 14, 12, 0)))).toEqual(new Date(Date.UTC(2026, 11, 15, 18, 9)));

            expect(nextCronTime('0 6 * * 1', new Date(Date.UTC(2026, 11, 14, 12, 0)))).toEqual(new Date(Date.UTC(2026, 11, 21, 6, 0)));

            expect(nextCronTime('30 * * * *', new Date(Date.UTC(2026, 11, 14, 12, 30)))).toEqual(new Date(Date.UTC(2026, 11, 14, 13, 30)));
        });
    });

    describe('accepting a submission', () => {

        it('records the accepting editor in the history entries', async () => {

            const submission_id = new ObjectId();

            await seed({
                aiidprod: {
                    incidents: [incident(1)],
                    reports: [report(1)],
                    submissions: [{ _id: submission_id, title: 'Submission', url: 'https://example.com/s', source_domain: 'example.com', user: 'subA', submitters: ['Sam'], date_published: '2024-01-01', date_submitted: '2024-01-02', date_downloaded: '2024-01-02', date_modified: '2024-01-02', authors: ['A'], text: 'Text', plain_text: 'Text', incident_date: '2024-01-01' }],
                },
            });

            mockSession('editor1');

            const response = await request(`
                mutation ($input: PromoteSubmissionToReportInput!) { promoteSubmissionToReport(input: $input) { incident_ids report_number } }
            `, { input: { submission_id, incident_ids: [], is_incident_report: true } });

            expect(response.body.errors).toBeUndefined();

            expect(await getCollection('history', 'reports').findOne({ report_number: 2 })).toMatchObject({ modifiedBy: 'subA', promotedBy: 'editor1' });

            expect(await getCollection('history', 'incidents').findOne({ incident_id: 2 })).toMatchObject({ modifiedBy: 'subA', promotedBy: 'editor1' });
        });
    });
});
