import { expect, it, jest } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { ObjectId } from "mongodb";
import { getClient, getCollection, makeRequest, mockSession, seedFixture, startTestServer } from "./utils";
import { AuditRecorder, auditedClient, diffRecords, MAX_RECORDS_PER_WRITE } from "../audit";

const USERS = [
    { userId: 'editor1', roles: ['incident_editor'], first_name: 'Edie', last_name: 'Tor' },
    { userId: 'admin1', roles: ['admin'], first_name: 'Ad', last_name: 'Min' },
    { userId: 'subscriber1', roles: ['subscriber'], first_name: 'Sub', last_name: 'Scriber' },
];

const incident = (incident_id: number, reports: number[]) => ({
    incident_id,
    title: `Incident ${incident_id}`,
    description: `Description of incident ${incident_id}`,
    date: '2024-01-01',
    reports,
    editors: [],
    'Alleged deployer of AI system': [],
    'Alleged developer of AI system': [],
    'Alleged harmed or nearly harmed parties': [],
    implicated_systems: [],
    editor_notes: '',
    flagged_dissimilar_incidents: [],
});

const report = (report_number: number) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    source_domain: 'example.com',
    text: 'Some text',
    plain_text: 'Some text',
    authors: ['Author'],
    submitters: ['Submitter'],
    date_published: '2024-01-01',
    date_submitted: '2024-01-02',
    date_downloaded: '2024-01-02',
    date_modified: '2024-01-02',
    epoch_date_published: 1704067200,
    epoch_date_submitted: 1704153600,
    epoch_date_modified: 1704153600,
    epoch_date_downloaded: 1704153600,
    language: 'en',
    image_url: 'https://example.com/a.jpg',
    cloudinary_id: 'a',
    tags: [],
    is_incident_report: true,
});

const SUBMISSION_ID = new ObjectId();

const seed = async () => {

    await seedFixture({
        aiidprod: {
            incidents: [incident(1, [1]), incident(2, [2])],
            reports: [report(1), report(2)],
            submissions: [{ _id: SUBMISSION_ID, title: 'A submission', url: 'https://example.com/s', text: 'Text', source_domain: 'example.com', authors: [], submitters: [] }],
        },
        history: { audit_log: [], incidents: [], reports: [] },
        customData: { users: USERS, subscriptions: [], notifications: [] },
    });
}

const log = () => getCollection('history', 'audit_log').find({}).sort({ _id: 1 }).toArray();

describe('Audit log', () => {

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

    it('records who changed which fields of a record, with the old and new values', async () => {

        await seed();

        mockSession('editor1');

        const response = await request(`mutation { updateOneIncident(filter: { incident_id: { EQ: 1 } }, update: { set: { title: "A better title" } }) { incident_id } }`);

        expect(response.body.errors).toBeUndefined();

        const entries = (await log()).filter((entry) => entry.collection === 'aiidprod.incidents');

        expect(entries).toHaveLength(1);

        expect(entries[0]).toMatchObject({
            mutation: 'updateOneIncident',
            editor: 'editor1',
            source: 'website',
            operation: 'update',
            id: '1',
            title: 'A better title',
        });

        expect(entries[0].changes).toEqual([{ field: 'title', before: 'Incident 1', after: 'A better title' }]);
    });

    it('records a deleted record with every field it had, so it can be restored', async () => {

        await seed();

        mockSession('editor1');

        await request(`mutation { deleteOneSubmission(filter: { _id: { EQ: "${SUBMISSION_ID}" } }) { _id } }`);

        const [entry] = await log();

        expect(entry).toMatchObject({ mutation: 'deleteOneSubmission', operation: 'delete', collection: 'aiidprod.submissions', id: SUBMISSION_ID.toHexString(), title: 'A submission', editor: 'editor1' });

        expect(entry.changes).toEqual(expect.arrayContaining([
            { field: 'title', before: 'A submission' },
            { field: 'url', before: 'https://example.com/s' },
            { field: 'text', before: 'Text' },
        ]));
    });

    it('records the incidents a report was removed from and added to, under one batch', async () => {

        await seed();

        mockSession('editor1');

        await request(`mutation { linkReportsToIncidents(input: { incident_ids: [2], report_numbers: [1] }) { incident_id } }`);

        const entries = (await log()).filter((entry) => entry.collection === 'aiidprod.incidents');

        const one = entries.find((entry) => entry.id === '1')!;

        const two = entries.find((entry) => entry.id === '2')!;

        expect(one.changes).toEqual(expect.arrayContaining([{ field: 'reports', before: [1], after: [] }]));

        expect(two.changes).toEqual(expect.arrayContaining([{ field: 'reports', before: [2], after: [2, 1] }]));

        expect(new Set(entries.map((entry) => entry.batch)).size).toBe(1);

        expect(entries.every((entry) => entry.mutation === 'linkReportsToIncidents')).toBe(true);

        // History copies are logs of their own, so they aren't logged again
        expect((await log()).some((entry) => entry.collection.startsWith('history.'))).toBe(false);
    });

    it('records role changes, and shows changes to users only to admins', async () => {

        await seed();

        mockSession('admin1');

        const response = await request(`mutation { updateOneUser(filter: { userId: { EQ: "subscriber1" } }, update: { set: { roles: ["subscriber", "incident_editor"] } }) { userId } }`);

        expect(response.body.errors).toBeUndefined();

        const [entry] = await log();

        expect(entry).toMatchObject({ collection: 'customData.users', id: 'subscriber1', editor: 'admin1' });

        expect(entry.changes).toEqual([{ field: 'roles', before: ['subscriber'], after: ['subscriber', 'incident_editor'] }]);

        const QUERY = `{ editorAuditLog(collection: "customData.users") { total collections entries { id editor_name changes { field before after } } } }`;

        const asAdmin = await request(QUERY);

        expect(asAdmin.body.data.editorAuditLog.total).toBe(1);

        expect(asAdmin.body.data.editorAuditLog.entries[0]).toMatchObject({
            id: 'subscriber1',
            editor_name: 'Ad Min',
            changes: [{ field: 'roles', before: '["subscriber"]', after: '["subscriber","incident_editor"]' }],
        });

        mockSession('editor1');

        const asEditor = await request(QUERY);

        expect(asEditor.body.data.editorAuditLog.total).toBe(0);

        expect(asEditor.body.data.editorAuditLog.collections).not.toContain('customData.users');
    });

    it('records nothing for a mutation the caller may not make', async () => {

        await seed();

        mockSession('subscriber1');

        const response = await request(`mutation { updateOneIncident(filter: { incident_id: { EQ: 1 } }, update: { set: { title: "Vandalized" } }) { incident_id } }`);

        expect(response.body.errors[0].message).toBe('not authorized');

        expect(await log()).toHaveLength(0);
    });

    it('filters the log by record, operation and editor', async () => {

        await seed();

        mockSession('editor1');

        await request(`mutation { updateOneIncident(filter: { incident_id: { EQ: 1 } }, update: { set: { title: "First" } }) { incident_id } }`);

        await request(`mutation { updateOneIncident(filter: { incident_id: { EQ: 2 } }, update: { set: { title: "Second" } }) { incident_id } }`);

        await request(`mutation { deleteOneSubmission(filter: { _id: { EQ: "${SUBMISSION_ID}" } }) { _id } }`);

        const query = async (args: string) => (await request(`{ editorAuditLog(${args}) { total editors { userId name } entries { id operation mutation } } }`)).body.data.editorAuditLog;

        expect((await query(`collection: "aiidprod.incidents", id: "2"`)).entries).toEqual([{ id: '2', operation: 'update', mutation: 'updateOneIncident' }]);

        expect((await query(`operation: "delete"`)).entries).toEqual([{ id: SUBMISSION_ID.toHexString(), operation: 'delete', mutation: 'deleteOneSubmission' }]);

        const all = await query(`editor: "editor1"`);

        expect(all.total).toBe(3);

        // Newest first
        expect(all.entries.map((entry: { operation: string }) => entry.operation)).toEqual(['delete', 'update', 'update']);

        expect(all.editors).toEqual([{ userId: 'editor1', name: 'Edie Tor' }]);

        expect((await query(`editor: "anonymous"`)).total).toBe(0);
    });
});

describe('Audited client', () => {

    const client = getClient();

    const NAME = 'audit_scratch';

    const collection = () => client.db('aiidprod').collection(NAME);

    const run = async (write: (audited: ReturnType<typeof auditedClient>) => Promise<unknown>) => {

        const recorder = new AuditRecorder(client, 'scriptedTest', { id: 'editor1', roles: ['incident_editor'], viaApiToken: true });

        await write(auditedClient(client, recorder));

        return recorder.entries;
    }

    const scratch = (audited: ReturnType<typeof auditedClient>) => audited.db('aiidprod').collection(NAME);

    beforeEach(async () => {

        await collection().deleteMany({});

        await collection().insertMany([
            { incident_id: 1, title: 'One', tags: ['a'] },
            { incident_id: 2, title: 'Two', tags: ['a'] },
            { incident_id: 3, title: 'Three', tags: ['b'] },
        ]);
    });

    it('records updates, upserts and deletions from each kind of write', async () => {

        const entries = await run(async (audited) => {

            await scratch(audited).updateMany({ tags: 'a' }, { $push: { tags: 'c' } } as any);

            await scratch(audited).updateOne({ incident_id: 4 }, { $set: { title: 'Four' } }, { upsert: true });

            await scratch(audited).findOneAndUpdate({ incident_id: 3 }, { $set: { title: 'Drei' } });

            await scratch(audited).deleteMany({ incident_id: { $in: [1, 2] } });

            await scratch(audited).bulkWrite([
                { insertOne: { document: { incident_id: 5, title: 'Five' } } },
                { updateOne: { filter: { incident_id: 3 }, update: { $set: { title: 'Trois' } } } },
            ]);
        });

        const summary = entries.map((entry) => `${entry.operation} ${entry.id} ${entry.changes.map((change) => change.field).join(',')}`);

        expect(summary).toEqual([
            'update 1 tags',
            'update 2 tags',
            'insert 4 ',
            'update 3 title',
            'delete 1 incident_id,tags,title',
            'delete 2 incident_id,tags,title',
            'update 3 title',
            'insert 5 ',
        ]);

        expect(entries.every((entry) => entry.source === 'api_token' && entry.editor === 'editor1' && entry.collection === `aiidprod.${NAME}`)).toBe(true);

        expect(new Set(entries.map((entry) => entry.batch)).size).toBe(1);
    });

    it('records nothing for a write that changed nothing, or only the modification date', async () => {

        const entries = await run(async (audited) => {

            await scratch(audited).updateOne({ incident_id: 1 }, { $set: { title: 'One' } });

            await scratch(audited).updateOne({ incident_id: 1 }, { $set: { date_modified: new Date() } });

            await scratch(audited).updateOne({ incident_id: 99 }, { $set: { title: 'Nobody' } });
        });

        expect(entries).toEqual([]);
    });

    it('summarizes a write that touches more records than are logged one by one', async () => {

        await collection().insertMany(Array.from({ length: MAX_RECORDS_PER_WRITE + 1 }, (_, i) => ({ incident_id: 100 + i, title: 'Many' })));

        const entries = await run((audited) => scratch(audited).updateMany({ title: 'Many' }, { $set: { title: 'Lots' } }));

        expect(entries).toHaveLength(1);

        expect(entries[0]).toMatchObject({ operation: 'bulk', count: MAX_RECORDS_PER_WRITE + 1 });

        expect(entries[0].filter).toBe('{"title":"Many"}');
    });

    it('leaves reads and other methods untouched', async () => {

        const entries = await run(async (audited) => {

            expect(await scratch(audited).countDocuments({ tags: 'a' })).toBe(2);

            expect((await scratch(audited).findOne({ incident_id: 2 }))?.title).toBe('Two');

            expect(audited.db('aiidprod').databaseName).toBe('aiidprod');
        });

        expect(entries).toEqual([]);
    });

    it('never copies secrets or embeddings into the log', () => {

        const changes = diffRecords(
            { userId: 'a', api_token_hash: 'old', embedding: { vector: [1, 2] }, name: 'A' },
            { userId: 'a', api_token_hash: 'new', embedding: { vector: [3, 4] }, name: 'A' },
        );

        expect(changes).toEqual([
            { field: 'api_token_hash', before: '[redacted]', after: '[redacted]' },
            { field: 'embedding', before: '[omitted]', after: '[omitted]' },
        ]);
    });
});
