import { MongoClient } from 'mongodb';
import { getClient, getCollection, seedFixture } from '../utils';
import {
    RestoreEntry,
    down,
    readEntries,
    restoreReports,
    up,
} from '../../../migrations/2026.12.06T18.00.00.restore-reports-unlinked-by-variants';

const report = (report_number: number, vector: number[] | null, fields: Record<string, unknown> = {}) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    source_domain: 'example.com',
    is_incident_report: true,
    ...(vector ? { embedding: { vector, from_text_hash: 'hash' } } : {}),
    ...fields,
});

const entry = (report_number: number, incident_id: number): RestoreEntry => ({
    report_number,
    incident_id,
    unlinked_between: ['2025-08-04', '2025-08-11'],
});

const incident = (incident_id: number) => getCollection('aiidprod', 'incidents').findOne({ incident_id });

describe('Migration: 2026.12.06T18.00.00.restore-reports-unlinked-by-variants', () => {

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
                    // Report 1 was taken from incident 1, which kept report 2
                    { incident_id: 1, title: 'Incident 1', reports: [2], embedding: { vector: [1, 1], from_reports: [2] } },
                    // Report 3 has been linked again, to incident 2
                    { incident_id: 2, title: 'Incident 2', reports: [3] },
                    { incident_id: 3, title: 'Incident 3', reports: [] },
                ],
                reports: [
                    report(1, [3, 3]),
                    report(2, [1, 1]),
                    report(3, null),
                    report(4, null),
                ],
            },
        });
    });

    test('Links a detached report back to its incident and recomputes the embedding', async () => {

        const restored = await restoreReports(client, [entry(1, 1)]);

        expect(restored).toEqual([entry(1, 1)]);

        const one = await incident(1);

        expect(one!.reports).toEqual([2, 1]);

        expect(one!.embedding.vector).toEqual([2, 2]);

        expect([...one!.embedding.from_reports].sort()).toEqual([1, 2]);

        const restoredReport = await getCollection('aiidprod', 'reports').findOne({ report_number: 1 });

        expect(restoredReport!.is_incident_report).toBe(true);
    });

    test('Skips reports linked elsewhere, missing reports and missing incidents', async () => {

        const restored = await restoreReports(client, [entry(3, 3), entry(5, 3), entry(4, 99)]);

        expect(restored).toEqual([]);

        expect((await incident(2))!.reports).toEqual([3]);

        expect((await incident(3))!.reports).toEqual([]);

        expect(await getCollection('aiidprod', 'incidents').countDocuments({ reports: 4 })).toBe(0);
    });

    test('Is idempotent', async () => {

        await restoreReports(client, [entry(1, 1)]);

        const second = await restoreReports(client, [entry(1, 1)]);

        expect(second).toEqual([]);

        expect((await incident(1))!.reports).toEqual([2, 1]);
    });

    test('up restores the reports in the data file, and down unlinks them again', async () => {

        await seedFixture({
            aiidprod: {
                incidents: [
                    { incident_id: 1, title: 'Incident 1', reports: [2], embedding: { vector: [1, 1], from_reports: [2] } },
                    { incident_id: 10, title: 'Incident 10', reports: [] },
                ],
                reports: [report(1, [3, 3]), report(2, [1, 1]), report(18, null)],
            },
        });

        const context = { context: { client } };

        await up(context);

        // The data file maps report 1 to incident 1 and report 18 to incident 10; its other entries are not in the fixture
        expect((await incident(1))!.reports).toEqual([2, 1]);

        expect((await incident(10))!.reports).toEqual([18]);

        await down(context);

        const one = await incident(1);

        expect(one!.reports).toEqual([2]);

        expect(one!.embedding).toEqual({ vector: [1, 1], from_reports: [2] });

        expect((await incident(10))!.reports).toEqual([]);

        const unlinked = await getCollection('aiidprod', 'reports').findOne({ report_number: 1 });

        expect(unlinked!.is_incident_report).toBe(true);
    });

    test('down leaves a listed report alone when it is linked to another incident', async () => {

        await seedFixture({
            aiidprod: {
                incidents: [
                    { incident_id: 1, title: 'Incident 1', reports: [2] },
                    { incident_id: 2, title: 'Incident 2', reports: [1] },
                ],
            },
        });

        await down({ context: { client } });

        expect((await incident(2))!.reports).toEqual([1]);
    });

    test('The data file lists each report once, with an incident and a week', () => {

        const entries = readEntries();

        expect(entries).toHaveLength(33);

        expect(new Set(entries.map((e) => e.report_number)).size).toBe(33);

        for (const e of entries) {

            expect(Number.isInteger(e.report_number)).toBe(true);

            expect(Number.isInteger(e.incident_id)).toBe(true);

            expect(e.unlinked_between).toHaveLength(2);

            expect(new Date(e.unlinked_between[0]) < new Date(e.unlinked_between[1])).toBe(true);
        }
    });
});
