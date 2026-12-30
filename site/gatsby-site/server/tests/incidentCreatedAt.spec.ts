import { expect, it } from '@jest/globals';
import { ApolloServer } from '@apollo/server';
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from './utils';

/** An incident's `created_at` is set when it is inserted and kept through edits. SEE: #4049 */
describe('Incident created_at', () => {

    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    const created = new Date('2025-03-23T14:02:11.120Z');

    beforeEach(async () => {
        await seedFixture({
            customData: { users: [{ userId: 'editor1', roles: ['incident_editor'] }] },
            aiidprod: {
                incidents: [
                    { incident_id: 1, title: 'Incident 1', date: '2024-11-14', editors: [], reports: [], created_at: created, editor_notes: '' },
                    { incident_id: 2, title: 'Incident 2', date: '2024-11-15', editors: [], reports: [], created_at: created, editor_notes: '' },
                ],
            },
            history: { incidents: [] },
        });

        mockSession('editor1');
    });

    const storedCreatedAt = async (incident_id: number) =>
        (await getCollection('aiidprod', 'incidents').findOne({ incident_id }))!.created_at;

    it('is set by the server when an incident is inserted', async () => {

        const before = Date.now();

        const response = await makeRequest(url, {
            query: `mutation ($data: IncidentInsertType!) { insertOneIncident(data: $data) { incident_id created_at } }`,
            variables: { data: { incident_id: 3, title: 'New', date: '2020-01-01', editor_notes: '', flagged_dissimilar_incidents: [], created_at: '2001-01-01T00:00:00.000Z' } },
        });

        expect(response.body.errors).toBeUndefined();

        const stored = await storedCreatedAt(3);

        expect(stored.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('is kept when an incident is updated or a version restored', async () => {

        const response = await makeRequest(url, {
            query: `mutation ($filter: IncidentFilterType!, $update: IncidentUpdateType!) { updateOneIncident(filter: $filter, update: $update) { title created_at } }`,
            variables: { filter: { incident_id: { EQ: 1 } }, update: { set: { title: 'Restored', created_at: '2018-03-18T00:00:00.000Z' } } },
        });

        expect(response.body.errors).toBeUndefined();

        expect(response.body.data.updateOneIncident).toEqual({ title: 'Restored', created_at: created.toISOString() });

        expect(await storedCreatedAt(1)).toEqual(created);
    });

    it('is kept by updates to many incidents', async () => {

        const response = await makeRequest(url, {
            query: `mutation ($filter: IncidentFilterType!, $update: IncidentUpdateType!) { updateManyIncidents(filter: $filter, update: $update) { modifiedCount } }`,
            variables: { filter: { incident_id: { IN: [1, 2] } }, update: { set: { editor_notes: 'checked', created_at: '2018-03-18T00:00:00.000Z' } } },
        });

        expect(response.body.errors).toBeUndefined();

        expect(response.body.data.updateManyIncidents.modifiedCount).toBe(2);

        expect(await storedCreatedAt(1)).toEqual(created);

        expect(await storedCreatedAt(2)).toEqual(created);
    });
});
