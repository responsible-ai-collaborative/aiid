import { expect, it, describe, beforeAll, afterAll } from '@jest/globals';
import { ApolloServer } from '@apollo/server';
import { MongoClient } from 'mongodb';
import { ObjectId } from 'bson';
import { getClient, getCollection, makeRequest, mockSession, seedFixture, startTestServer } from './utils';
import { cloudinaryIdFor, fillMissingIncidentImages, hasImage, pickIncidentImage } from '../incidentImage';

/** An incident's own image. SEE: server/incidentImage.ts */

const incident = (incident_id: number, extra: Record<string, unknown> = {}) => ({
    incident_id,
    title: `Incident ${incident_id}`,
    description: `Description ${incident_id}`,
    date: '2024-01-01',
    editor_notes: '',
    editors: [],
    reports: [],
    flagged_dissimilar_incidents: [],
    editor_similar_incidents: [],
    editor_dissimilar_incidents: [],
    nlp_similar_incidents: [],
    'Alleged deployer of AI system': [],
    'Alleged developer of AI system': [],
    'Alleged harmed or nearly harmed parties': [],
    implicated_systems: [],
    ...extra,
});

const report = (report_number: number, extra: Record<string, unknown> = {}) => ({
    report_number,
    title: `Report ${report_number}`,
    url: `https://example.com/${report_number}`,
    source_domain: 'example.com',
    text: 'Text',
    plain_text: 'Text',
    authors: ['Author'],
    submitters: ['Submitter'],
    language: 'en',
    tags: [],
    date_published: '2024-01-01',
    date_submitted: '2024-01-02',
    date_downloaded: '2024-01-02',
    date_modified: '2024-01-02',
    epoch_date_published: 1704067200,
    epoch_date_submitted: 1704153600,
    epoch_date_modified: 1704153600,
    image_url: '',
    cloudinary_id: '',
    ...extra,
});

const image = (n: number) => ({ image_url: `https://example.com/${n}.jpg`, cloudinary_id: `reports/example.com/${n}.jpg` });

describe('Incident images', () => {

    describe('the rule', () => {

        it('ignores placeholders and Cloudinary IDs made from empty addresses', () => {

            expect(hasImage({ image_url: '', cloudinary_id: 'reports/' })).toBe(false);

            expect(hasImage({ image_url: ' ', cloudinary_id: 'legacy/placeholder' })).toBe(false);

            expect(hasImage({ image_url: 'https://example.com/placeholder.png' })).toBe(false);

            expect(hasImage({ cloudinary_id: 'reports/example.com/1.jpg' })).toBe(true);

            expect(hasImage({ image_url: 'https://example.com/1.jpg' })).toBe(true);
        });

        it('picks the earliest published report with an image', () => {

            expect(pickIncidentImage([
                { report_number: 1, epoch_date_published: 300, ...image(1) },
                { report_number: 2, epoch_date_published: 100, image_url: '', cloudinary_id: 'reports/' },
                { report_number: 4, epoch_date_published: 200, ...image(4) },
                { report_number: 3, epoch_date_published: 200, image_url: 'https://example.com/3.jpg' },
            ])).toEqual({ image_url: 'https://example.com/3.jpg', cloudinary_id: cloudinaryIdFor('https://example.com/3.jpg') });

            expect(pickIncidentImage([{ report_number: 1, image_url: '' }])).toBeNull();
        });
    });

    describe('filling', () => {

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
                    incident(1, { reports: [1, 2] }),
                    // Keeps the image it has.
                    incident(2, { reports: [3], image_url: 'https://covers.example/2.png', cloudinary_id: 'reports/covers.example/2.png' }),
                    incident(3, { reports: [4] }),
                ],
                reports: [
                    report(1, { epoch_date_published: 200, ...image(1) }),
                    report(2, { epoch_date_published: 100, ...image(2) }),
                    report(3, image(3)),
                    report(4),
                ],
            },
        });

        it('gives incidents without an image the image of their earliest report with one', async () => {

            await seed();

            expect(await fillMissingIncidentImages(client, {})).toEqual([1]);

            const incidents = getCollection('aiidprod', 'incidents');

            expect(await incidents.findOne({ incident_id: 1 })).toMatchObject(image(2));

            expect(await incidents.findOne({ incident_id: 2 })).toMatchObject({ image_url: 'https://covers.example/2.png' });

            expect((await incidents.findOne({ incident_id: 3 }))!.image_url).toBeUndefined();
        });
    });

    describe('when reports are saved and linked', () => {

        let server: ApolloServer, url: string;

        beforeAll(async () => {
            ({ server, url } = await startTestServer());
        });

        afterAll(async () => {
            await server?.stop();
        });

        const seed = () => seedFixture({
            customData: { users: [{ userId: 'editor1', roles: ['incident_editor', 'admin'] }] },
            aiidprod: {
                incidents: [incident(1, { reports: [1] }), incident(2, { reports: [] })],
                reports: [report(1), report(2, image(2))],
                entities: [],
            },
            history: { incidents: [], reports: [] },
        });

        const incidents = () => getCollection('aiidprod', 'incidents');

        it('gives an incident the image a report is saved with', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, {
                query: `mutation ($filter: ReportFilterType!, $update: ReportUpdateType!) {
                    updateOneReport(filter: $filter, update: $update) { report_number }
                }`,
                variables: { filter: { report_number: { EQ: 1 } }, update: { set: image(1) } },
            });

            expect(response.body.errors).toBeUndefined();

            expect(await incidents().findOne({ incident_id: 1 })).toMatchObject(image(1));

            // Saved again with another image, the incident keeps the first.
            await makeRequest(url, {
                query: `mutation ($filter: ReportFilterType!, $update: ReportUpdateType!) {
                    updateOneReport(filter: $filter, update: $update) { report_number }
                }`,
                variables: { filter: { report_number: { EQ: 1 } }, update: { set: image(9) } },
            });

            expect(await incidents().findOne({ incident_id: 1 })).toMatchObject(image(1));
        });

        it('gives an incident the image of a report linked to it', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, {
                query: `mutation ($input: LinkReportsToIncidentsInput!) {
                    linkReportsToIncidents(input: $input) { incident_id image_url cloudinary_id }
                }`,
                variables: { input: { incident_ids: [2], report_numbers: [2] } },
            });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.linkReportsToIncidents).toEqual([{ incident_id: 2, ...image(2) }]);
        });

        it('gives the new incident of a promoted submission its image', async () => {

            await seedFixture({
                customData: { users: [{ userId: 'editor1', roles: ['incident_editor', 'admin'] }] },
                aiidprod: {
                    incidents: [incident(1, { reports: [1] })],
                    reports: [report(1)],
                    submissions: [{ _id: new ObjectId('5f8f4b3b9b3e6f001f3b3b3b'), title: 'Submission', ...image(5) }],
                },
            });

            mockSession('editor1');

            const response = await makeRequest(url, {
                query: `mutation ($input: PromoteSubmissionToReportInput!) {
                    promoteSubmissionToReport(input: $input) { incident_ids report_number }
                }`,
                variables: { input: { submission_id: '5f8f4b3b9b3e6f001f3b3b3b', is_incident_report: true, incident_ids: [] } },
            });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.promoteSubmissionToReport).toEqual({ incident_ids: [2], report_number: 2 });

            expect(await incidents().findOne({ incident_id: 2 })).toMatchObject(image(5));
        });

        it('gives a new incident the image of its reports', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, {
                query: `mutation ($data: IncidentInsertType!) {
                    insertOneIncident(data: $data) { incident_id image_url cloudinary_id }
                }`,
                variables: {
                    data: {
                        incident_id: 3,
                        title: 'Incident 3',
                        description: 'Incident 3',
                        date: '2024-01-01',
                        editor_notes: '',
                        flagged_dissimilar_incidents: [],
                        reports: { link: [2] },
                        editors: { link: [] },
                    },
                },
            });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.insertOneIncident).toEqual({ incident_id: 3, ...image(2) });

            expect(await getCollection('history', 'incidents').findOne({ incident_id: 3 })).toMatchObject(image(2));
        });
    });
});
