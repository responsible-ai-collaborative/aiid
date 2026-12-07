import { ApolloServer } from "@apollo/server";
import { MongoClient } from 'mongodb';
import { getClient, getCollection, makeRequest, mockSession, seedFixture, startTestServer } from '../utils';
import { epochRepair, up } from '../../../migrations/2026.12.06T12.00.00.fix-nan-report-epochs';

// The variants table's query (src/graphql/variants.js), trimmed to the fields that matter here
const FIND_VARIANTS = `
    query {
        reports(filter: { OR: [{ title: { EQ: "" } }, { url: { EQ: "" } }, { source_domain: { EQ: "" } }] }) {
            report_number
            date_published
            epoch_date_published
            epoch_date_submitted
        }
    }
`;

const variant = (fields: Record<string, unknown>) => ({
    title: '',
    url: '',
    source_domain: '',
    is_incident_report: false,
    date_published: new Date('2024-03-01T00:00:00Z'),
    date_submitted: new Date('2024-03-05T00:00:00Z'),
    epoch_date_published: 1709251200,
    epoch_date_submitted: 1709596800,
    ...fields,
});

describe('Migration: 2026.12.06T12.00.00.fix-nan-report-epochs', () => {

    let client: MongoClient, server: ApolloServer, url: string;

    beforeAll(async () => {
        client = getClient();

        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await seedFixture({ aiidprod: { reports: [] }, history: { reports: [] } });

        await server?.stop();

        await client.close();
    });

    beforeEach(async () => {
        await seedFixture({
            customData: { users: [{ userId: '123', roles: [] }] },
            aiidprod: {
                reports: [
                    variant({ report_number: 1 }),
                    // Valid date_published, NaN epoch: recomputed from the date
                    variant({ report_number: 2, epoch_date_published: NaN }),
                    // No usable date_published: both come from date_submitted
                    variant({ report_number: 3, date_published: null, epoch_date_published: NaN }),
                    variant({ report_number: 4, epoch_date_submitted: NaN }),
                ],
            },
            history: {
                reports: [
                    { report_number: 2, date_published: new Date('2024-03-01T00:00:00Z'), date_modified: new Date('2024-04-01T00:00:00Z'), epoch_date_published: NaN, epoch_date_modified: NaN },
                ],
            },
        });
    });

    test('the variants query fails while a report has a NaN epoch, and works after the migration', async () => {

        mockSession('123');

        const before = await makeRequest(url, { query: FIND_VARIANTS });

        expect(before.body.errors.map((error: any) => error.message)).toContain('Int cannot represent non-integer value: NaN');

        await up({ context: { client } } as any);

        const after = await makeRequest(url, { query: FIND_VARIANTS });

        expect(after.body.errors).toBeUndefined();

        expect(after.body.data.reports.map((r: any) => [r.report_number, r.epoch_date_published, r.epoch_date_submitted])).toEqual([
            [1, 1709251200, 1709596800],
            [2, 1709251200, 1709596800],
            [3, 1709596800, 1709596800],
            [4, 1709251200, 1709596800],
        ]);

        const repaired = await getCollection('aiidprod', 'reports').findOne({ report_number: 3 });

        expect(repaired?.date_published).toEqual(new Date('2024-03-05T00:00:00Z'));

        const history = await getCollection('history', 'reports').findOne({ report_number: 2 });

        expect([history?.epoch_date_published, history?.epoch_date_modified]).toEqual([1709251200, 1711929600]);
    });

    test('leaves whole-number epochs alone and is idempotent', async () => {

        await up({ context: { client } } as any);

        const first = await getCollection('aiidprod', 'reports').find({}).sort({ report_number: 1 }).toArray();

        await up({ context: { client } } as any);

        const second = await getCollection('aiidprod', 'reports').find({}).sort({ report_number: 1 }).toArray();

        expect(second).toEqual(first);

        expect(epochRepair({ epoch_date_published: 1709251200 }, ['epoch_date_published'])).toBeNull();
        expect(epochRepair({ epoch_date_published: NaN }, ['epoch_date_published'])).toBeNull();
    });
});
