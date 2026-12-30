import { expect, it, jest } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { ObjectId } from "mongodb";
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from "./utils";

const DAY = 24 * 60 * 60 * 1000;

const NOW = new Date();

const ago = (days: number) => new Date(NOW.getTime() - days * DAY);

const day = (days: number) => ago(days).toISOString().slice(0, 10);

const USERS = [
    { userId: 'editor1', roles: ['incident_editor'], first_name: 'Edie', last_name: 'Tor' },
    { userId: 'subscriber1', roles: ['subscriber'], first_name: 'Sub', last_name: 'Scriber' },
];

const report = (report_number: number, extra: Record<string, unknown> = {}) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    source_domain: 'example.com',
    text: 'Twelve chars',
    plain_text: 'Twelve chars',
    language: 'en',
    tags: [],
    date_submitted: new Date('2024-01-02'),
    date_modified: new Date('2024-01-02'),
    ...extra,
});

const incident = (incident_id: number, extra: Record<string, unknown> = {}) => ({
    incident_id,
    title: `Incident ${incident_id}`,
    description: 'A description',
    reports: [incident_id],
    flagged_dissimilar_incidents: [],
    date_modified: new Date('2024-01-01'),
    ...extra,
});

const translation = (report_number: number, language: string, extra: Record<string, unknown> = {}) => ({
    report_number,
    language,
    title: `Título ${report_number}`,
    text: 'Texto',
    plain_text: 'Texto',
    dirty: false,
    ...extra,
});

describe('Editor console queues', () => {

    let server: ApolloServer, url: string;

    const languages = process.env.GATSBY_AVAILABLE_LANGUAGES;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
        process.env.GATSBY_AVAILABLE_LANGUAGES = 'en,es';
    });

    afterAll(async () => {
        process.env.GATSBY_AVAILABLE_LANGUAGES = languages;
        await server?.stop();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    const request = async (query: string, variables?: Record<string, unknown>) => makeRequest(url, { query, variables });

    describe('Review inbox', () => {

        const QUERY = `{ editorReviewInbox { counts { kind count } items { kind id title detail since link } } }`;

        const submissionId = new ObjectId();

        const seed = () => seedFixture({
            aiidprod: {
                submissions: [
                    { _id: submissionId, title: 'Waiting submission', url: 'https://news.com/a', source_domain: 'news.com', date_submitted: day(5) },
                    { _id: new ObjectId(), title: 'Rejected submission', url: 'https://news.com/b', status: 'rejected', date_submitted: day(9) },
                    { _id: new ObjectId(), title: 'Submitted article', url: 'https://news.com/submitted', date_submitted: day(1) },
                ],
                reports: [
                    report(1, { flag: true, date_modified: ago(3) }),
                    report(2),
                    report(3, { title: '', url: '', source_domain: '', text: 'A variant', tags: ['variant:unreviewed'], date_submitted: ago(2) }),
                    report(4, { title: '', url: '', source_domain: '', text: 'An approved variant', tags: ['variant:approved'] }),
                ],
                incidents: [incident(1, { flagged_dissimilar_incidents: [2, 2], date_modified: ago(4) }), incident(2), incident(3, { flagged_dissimilar_incidents: [1] })],
                duplicates: [{ duplicate_incident_number: 3, true_incident_number: 1 }],
                candidates: [
                    { url: 'https://news.com/new', title: 'A matched article', match: true, date_published: day(1) },
                    { url: 'https://news.com/submitted', title: 'Already submitted', match: true, date_published: day(1) },
                    { url: 'https://news.com/dismissed', title: 'Dismissed', match: true, dismissed: true, date_published: day(1) },
                    { url: 'https://news.com/old', title: 'Too old', match: true, date_published: day(30) },
                ],
                classifications: [
                    { _id: new ObjectId(), namespace: 'CSETv1', incidents: [2], reports: [], publish: false, attributes: [] },
                    { _id: new ObjectId(), namespace: 'GMF', incidents: [2], reports: [], publish: true, attributes: [] },
                ],
            },
            customData: { users: USERS },
        });

        it('lists everything waiting for an editor, oldest first, with a count per kind', async () => {

            await seed();

            mockSession('editor1');

            const response = await request(QUERY);

            expect(response.body.errors).toBeUndefined();

            const { counts, items } = response.body.data.editorReviewInbox;

            expect(Object.fromEntries(counts.map((count: { kind: string, count: number }) => [count.kind, count.count]))).toEqual({
                submission: 2,
                flagged_report: 1,
                // Incident 3 is a duplicate of 1, so its flag is no longer waiting
                similarity_flag: 1,
                variant: 1,
                news_article: 1,
                classification: 1,
            });

            const waiting = items.filter((item: { kind: string }) => item.kind !== 'classification');

            expect(waiting.map((item: { kind: string, id: string }) => `${item.kind} ${item.id}`)).toEqual([
                `submission ${submissionId}`,
                'similarity_flag 1',
                'flagged_report 1',
                'variant 3',
                expect.stringMatching(/^submission /),
                expect.stringMatching(/^news_article /),
            ]);

            expect(items.find((item: { kind: string }) => item.kind === 'submission')).toMatchObject({
                title: 'Waiting submission',
                link: `/apps/submitted/?editSubmission=${submissionId}`,
            });

            expect(items.find((item: { kind: string }) => item.kind === 'similarity_flag').detail).toBe('#2');

            expect(items.find((item: { kind: string }) => item.kind === 'news_article').title).toBe('A matched article');

            expect(items.find((item: { kind: string }) => item.kind === 'classification')).toMatchObject({ title: 'CSETv1', link: '/cite/2/' });
        });

        it('is for editors only', async () => {

            await seed();

            mockSession('subscriber1');

            expect((await request(QUERY)).body.errors[0].message).toBe('not authorized');
        });
    });

    describe('Translation status', () => {

        const seed = (runs: Record<string, unknown>[] = []) => seedFixture({
            aiidprod: {
                reports: [
                    report(1),
                    report(2),
                    report(3, { language: 'es' }),
                    report(4, { tags: ['variant:unreviewed'] }),
                    report(5, { title: '' }),
                    report(6, { date_submitted: new Date('2020-01-01') }),
                ],
                incidents: [incident(1), incident(2)],
            },
            translations: {
                reports: [
                    translation(1, 'es'),
                    translation(2, 'es', { dirty: true }),
                    translation(3, 'en', { title: ' ' }),
                ],
                incidents: [{ incident_id: 1, language: 'es', title: 'Incidente', description: 'Una descripción', dirty: false }],
                runs,
            },
            customData: { users: USERS },
        });

        it('counts translated, missing and out-of-date records per language, by the translators\' rules', async () => {

            await seed([
                {
                    kind: 'reports', started_at: ago(1), finished_at: ago(1), dry_run: true, max_chars_per_run: 2000000, date_start: '2021-01-01',
                    planned: [{ language: 'es', new: 1, dirty: 1, chars: 40 }], planned_chars: 40, chars_sent: 0,
                    failures: [{ id: 2, language: 'es', message: 'Backend Error' }], error: null,
                },
            ]);

            mockSession('editor1');

            const response = await request(`{ editorTranslationStatus {
                languages { language reports { translated missing dirty chars } incidents { translated missing dirty } }
                pending_chars { reports incidents }
                max_chars_per_run
                runs { kind dry_run failures { id language message } }
            } }`);

            expect(response.body.errors).toBeUndefined();

            const status = response.body.data.editorTranslationStatus;

            // Report 4 is an unreviewed variant, 5 has no title and 6 predates the last run's start date
            expect(status.languages).toEqual([
                // Report 3 is in Spanish; its English translation has a blank title, so it is missing
                { language: 'en', reports: { translated: 0, missing: 1, dirty: 0, chars: 20 }, incidents: null },
                { language: 'es', reports: { translated: 1, missing: 0, dirty: 1, chars: 20 }, incidents: { translated: 1, missing: 1, dirty: 0 } },
            ]);

            expect(status.pending_chars.reports).toBe(40);

            expect(status.max_chars_per_run).toBe(2000000);

            expect(status.runs).toEqual([{ kind: 'reports', dry_run: true, failures: [{ id: 2, language: 'es', message: 'Backend Error' }] }]);

            const queue = await request(`{ editorTranslationQueue(kind: "reports", language: "es") { total items { id state chars } } }`);

            expect(queue.body.data.editorTranslationQueue).toEqual({ total: 1, items: [{ id: 2, state: 'dirty', chars: 20 }] });
        });

        it('queues records for re-translation by marking their translations dirty, sending nothing', async () => {

            await seed();

            mockSession('editor1');

            const response = await request(`mutation { editorQueueRetranslation(kind: "reports", ids: [1, 2, 6], languages: ["es", "xx"]) { marked untranslated } }`);

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.editorQueueRetranslation).toEqual({ marked: 2, untranslated: [6] });

            const stored = await getCollection('translations', 'reports').find({ language: 'es' }).sort({ report_number: 1 }).toArray();

            expect(stored.map((doc) => [doc.report_number, doc.dirty])).toEqual([[1, true], [2, true]]);

            const refused = await request(`mutation { editorQueueRetranslation(kind: "reports", ids: [1], languages: ["xx"]) { marked } }`);

            expect(refused.body.errors[0].message).toBe('Choose at least one configured language');
        });
    });
});
