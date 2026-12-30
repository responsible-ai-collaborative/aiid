import { MongoClient } from 'mongodb';
import { getClient, getCollection, seedFixture } from '../utils';
import { down, up } from '../../../migrations/2026.12.30T12.00.00.incident-images';

const report = (report_number: number, extra: Record<string, unknown> = {}) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    epoch_date_published: 1704067200,
    image_url: '',
    cloudinary_id: '',
    ...extra,
});

const image = (n: number) => ({ image_url: `https://example.com/${n}.jpg`, cloudinary_id: `reports/example.com/${n}.jpg` });

describe('Migration: 2026.12.30T12.00.00.incident-images', () => {

    let client: MongoClient;

    beforeAll(() => {
        client = getClient();
    });

    afterAll(async () => {
        await client.close();
    });

    const seed = () => seedFixture({
        aiidprod: {
            incidents: [
                { incident_id: 1, title: 'Two reports with images', reports: [1, 2] },
                { incident_id: 2, title: 'Has its own image', reports: [3], image_url: 'https://covers.example/2.png', cloudinary_id: 'reports/covers.example/2.png' },
                { incident_id: 3, title: 'Only a placeholder', reports: [4] },
                { incident_id: 4, title: 'No reports', reports: [] },
            ],
            reports: [
                report(1, { epoch_date_published: 200, ...image(1) }),
                report(2, { epoch_date_published: 100, ...image(2) }),
                report(3, image(3)),
                report(4, { image_url: 'https://example.com/placeholder.png', cloudinary_id: 'reports/' }),
            ],
        },
    });

    const incidents = () => getCollection('aiidprod', 'incidents');

    it('gives each incident the image of its earliest published report with one', async () => {

        await seed();

        await up({ context: { client } });

        expect(await incidents().findOne({ incident_id: 1 })).toMatchObject(image(2));

        expect(await incidents().findOne({ incident_id: 2 })).toMatchObject({ image_url: 'https://covers.example/2.png', cloudinary_id: 'reports/covers.example/2.png' });

        for (const incident_id of [3, 4]) {

            const incident = await incidents().findOne({ incident_id });

            expect(incident!.image_url).toBeUndefined();

            expect(incident!.cloudinary_id).toBeUndefined();
        }
    });

    it('changes nothing when run again', async () => {

        await seed();

        await up({ context: { client } });

        const first = await incidents().find({}, { projection: { _id: 0 } }).sort({ incident_id: 1 }).toArray();

        await up({ context: { client } });

        expect(await incidents().find({}, { projection: { _id: 0 } }).sort({ incident_id: 1 }).toArray()).toEqual(first);
    });

    it('removes the fields when rolled back', async () => {

        await seed();

        await up({ context: { client } });

        await down({ context: { client } });

        expect(await incidents().countDocuments({ $or: [{ image_url: { $exists: true } }, { cloudinary_id: { $exists: true } }] })).toBe(0);
    });
});
