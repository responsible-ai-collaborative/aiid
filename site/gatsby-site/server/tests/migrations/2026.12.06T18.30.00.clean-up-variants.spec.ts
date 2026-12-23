import { MongoClient } from 'mongodb';
import { getClient, getCollection, seedFixture } from '../utils';
import {
    down,
    linkVariants,
    readCleanup,
    removeVariants,
    up,
} from '../../../migrations/2026.12.06T18.30.00.clean-up-variants';

const cleanup = readCleanup();

const createdAt = (report_number: number) => {
    const entry = [...cleanup.remove, ...cleanup.link].find((e) => e.report_number === report_number);

    return new Date(entry!.created_at);
};

const firstScannerInput = cleanup.remove.find((e) => e.reason === 'automated security scanner input')!.report_number;

const variant = (report_number: number, fields: Record<string, unknown> = {}) => ({
    report_number,
    title: '',
    url: '',
    source_domain: '',
    is_incident_report: false,
    text: 'Variant text',
    tags: ['variant:unreviewed'],
    created_at: fields.created_at ?? createdAt(report_number),
    ...fields,
});

const report = (report_number: number, vector: number[]) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    source_domain: 'example.com',
    is_incident_report: true,
    embedding: { vector, from_text_hash: 'hash' },
});

const reportExists = async (report_number: number) =>
    (await getCollection('aiidprod', 'reports').countDocuments({ report_number })) > 0;

const incident = (incident_id: number) => getCollection('aiidprod', 'incidents').findOne({ incident_id });

describe('Migration: 2026.12.06T18.30.00.clean-up-variants', () => {

    let client: MongoClient;

    beforeAll(async () => {
        client = getClient();
    });

    afterAll(async () => {
        await seedFixture({ aiidprod: { incidents: [], reports: [] } });

        await client.close();
    });

    beforeEach(async () => {
        await seedFixture({
            aiidprod: {
                incidents: [
                    // Variant 2587 is linked to incident 464, whose embedding is stale
                    { incident_id: 464, title: 'Incident 464', reports: [10, 2587], embedding: { vector: [9, 9], from_reports: [10, 2587] } },
                    { incident_id: 872, title: 'Incident 872', reports: [11], embedding: { vector: [2, 2], from_reports: [11] } },
                    { incident_id: 1329, title: 'Incident 1329', reports: [] },
                ],
                reports: [
                    report(10, [1, 1]),
                    report(11, [2, 2]),
                    variant(2587, { tags: ['variant:approved'] }),
                    variant(6124),
                    variant(firstScannerInput),
                    // A listed number that holds something other than the reviewed variant
                    { ...report(4332, [3, 3]), created_at: createdAt(4332) },
                    variant(5039, { created_at: new Date('2026-01-01T00:00:00Z') }),
                    // To link
                    variant(5539),
                    variant(6808),
                    // Its incident (1153) is not in the fixture
                    variant(6807),
                    // Left for an editor
                    variant(6353, { created_at: new Date('2025-10-20T00:00:00Z') }),
                ],
            },
        });
    });

    test('Removes the listed variants and recomputes the embedding of an incident one was linked to', async () => {

        const removed = await removeVariants(client, cleanup.remove);

        expect(removed).toBe(3);

        for (const number of [2587, 6124, firstScannerInput]) {

            expect(await reportExists(number)).toBe(false);
        }

        const fourSixFour = await incident(464);

        expect(fourSixFour!.reports).toEqual([10]);

        expect(fourSixFour!.embedding).toEqual({ vector: [1, 1], from_reports: [10] });
    });

    test('Leaves a listed number alone when it no longer holds the reviewed variant', async () => {

        await removeVariants(client, cleanup.remove);

        expect(await reportExists(4332)).toBe(true);

        expect(await reportExists(5039)).toBe(true);
    });

    test('Links the listed variants whose incident exists, and leaves the others', async () => {

        const linked = await linkVariants(client, cleanup.link);

        expect(linked).toBe(2);

        const eightSevenTwo = await incident(872);

        expect(eightSevenTwo!.reports).toEqual([11, 5539]);

        // Variants have no embedding, so the incident's embedding is unchanged
        expect(eightSevenTwo!.embedding).toEqual({ vector: [2, 2], from_reports: [11] });

        expect((await incident(1329))!.reports).toEqual([6808]);

        expect(await getCollection('aiidprod', 'incidents').countDocuments({ reports: { $in: [6807, 6353] } })).toBe(0);

        const linkedVariant = await getCollection('aiidprod', 'reports').findOne({ report_number: 5539 });

        expect(linkedVariant!.is_incident_report).toBe(false);

        expect(linkedVariant!.tags).toEqual(['variant:unreviewed']);
    });

    test('Does not move a listed variant that an editor has linked elsewhere', async () => {

        await getCollection('aiidprod', 'incidents').updateOne({ incident_id: 464 }, { $push: { reports: 5539 } } as any);

        await linkVariants(client, cleanup.link);

        expect((await incident(872))!.reports).toEqual([11]);

        expect((await incident(464))!.reports).toContain(5539);
    });

    test('up is idempotent, leaves unlisted variants alone, and down unlinks the linked variants', async () => {

        const context = { context: { client } };

        await up(context);

        await up(context);

        expect(await reportExists(6353)).toBe(true);

        expect(await reportExists(6807)).toBe(true);

        expect((await incident(872))!.reports).toEqual([11, 5539]);

        await down(context);

        expect((await incident(872))!.reports).toEqual([11]);

        expect((await incident(1329))!.reports).toEqual([]);

        expect(await reportExists(5539)).toBe(true);
    });

    test('The data file accounts for every variant once', () => {

        expect(cleanup.link).toHaveLength(27);

        expect(cleanup.remove).toHaveLength(778);

        expect(cleanup.remove.filter((e) => e.reason === 'automated security scanner input')).toHaveLength(754);

        const numbers = [
            ...cleanup.link.map((e) => e.report_number),
            ...cleanup.remove.map((e) => e.report_number),
            ...cleanup.left_for_editors,
            ...cleanup.kept,
        ];

        expect(numbers).toHaveLength(812);

        expect(new Set(numbers).size).toBe(812);

        for (const e of [...cleanup.link, ...cleanup.remove]) {

            expect(Number.isNaN(new Date(e.created_at).getTime())).toBe(false);
        }

        for (const e of cleanup.remove) {

            expect(e.reason).not.toBe('');
        }
    });
});
