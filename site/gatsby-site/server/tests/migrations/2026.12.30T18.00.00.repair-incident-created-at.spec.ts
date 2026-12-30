import { MongoClient, ObjectId } from 'mongodb';
import { getClient, getCollection, seedFixture } from '../utils';
import { creationDate, isMidnightUtc, up } from '../../../migrations/2026.12.30T18.00.00.repair-incident-created-at';

/** An ObjectId whose timestamp is `date` */
const idAt = (date: string) => ObjectId.createFromTime(Math.floor(new Date(date).getTime() / 1000));

describe('Migration: 2026.12.30T18.00.00.repair-incident-created-at', () => {

    let client: MongoClient;

    beforeAll(async () => {
        client = getClient();
    });

    afterAll(async () => {
        await seedFixture({ aiidprod: { incidents: [] }, history: { incidents: [] } });

        await client.close();
    });

    it('recognizes the dates the 2024 migration wrote', () => {

        expect(isMidnightUtc(new Date('2019-05-01'))).toBe(true);

        expect(isMidnightUtc(new Date('2025-03-23T14:02:11.120Z'))).toBe(false);

        expect(isMidnightUtc('2019-05-01')).toBe(false);
    });

    it('trusts a first history entry only when the incident _id agrees', () => {

        const incident = { _id: idAt('2025-03-23T14:02:11Z') };

        expect(creationDate(incident, { date_modified: new Date('2025-03-23T14:02:10Z') })).toEqual(new Date('2025-03-23T14:02:10Z'));

        expect(creationDate(incident, { date_modified: '2025-03-23T14:02:10.000Z' })).toEqual(new Date('2025-03-23T14:02:10Z'));

        expect(creationDate(incident, { date_modified: new Date('2025-06-01T09:00:00Z') })).toBeNull();

        expect(creationDate(incident, { date_modified: null })).toBeNull();

        expect(creationDate(incident, null)).toBeNull();
    });

    it('repairs legacy dates it can establish, clears the rest, and keeps real ones', async () => {

        const opened = new Date('2023-08-10T16:20:05.300Z');

        const real = new Date('2025-03-23T14:02:11.120Z');

        await seedFixture({
            aiidprod: {
                incidents: [
                    // Moved in April 2022, history kept from later: no reliable date
                    { _id: idAt('2022-04-13T00:00:00Z'), incident_id: 1, date: '2018-03-18', created_at: new Date('2018-03-18') },
                    // Opened in 2023 with a history entry at its creation
                    { _id: idAt('2023-08-10T16:20:04Z'), incident_id: 2, date: '2023-07-01', created_at: new Date('2023-07-01') },
                    // Created by the API, with a real date
                    { _id: idAt('2025-03-23T14:02:11Z'), incident_id: 3, date: '2024-11-14', created_at: real },
                    // No created_at and no history
                    { _id: idAt('2023-01-05T10:00:00Z'), incident_id: 4, date: '2022-12-01' },
                ],
            },
            history: {
                incidents: [
                    { _id: idAt('2023-11-01T00:00:00Z'), incident_id: 1, date_modified: new Date('2023-11-01T12:00:00Z'), created_at: new Date('2018-03-18') },
                    { _id: idAt('2023-08-10T16:20:05Z'), incident_id: 2, date_modified: opened, created_at: new Date('2023-07-01') },
                    { _id: idAt('2024-01-02T00:00:00Z'), incident_id: 2, date_modified: new Date('2024-01-02T08:00:00Z'), created_at: new Date('2023-07-01') },
                    { _id: idAt('2025-03-23T14:02:12Z'), incident_id: 3, date_modified: real, created_at: real },
                ],
            },
        });

        await up({ context: { client } });

        const createdAt = async (incident_id: number) =>
            (await getCollection('aiidprod', 'incidents').findOne({ incident_id }))!.created_at;

        expect(await createdAt(1)).toBeUndefined();

        expect(await createdAt(2)).toEqual(opened);

        expect(await createdAt(3)).toEqual(real);

        expect(await createdAt(4)).toBeUndefined();

        const history = await getCollection('history', 'incidents').find({ incident_id: { $in: [1, 2] } }).sort({ _id: 1 }).toArray();

        expect(history.map((entry) => [entry.incident_id, entry.created_at])).toEqual([
            [2, opened],
            [1, undefined],
            [2, opened],
        ]);

        // Running again changes nothing
        await up({ context: { client } });

        expect(await createdAt(2)).toEqual(opened);

        expect(await createdAt(1)).toBeUndefined();
    });
});
