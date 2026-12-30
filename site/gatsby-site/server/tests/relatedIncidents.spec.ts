import { expect, it, describe, beforeAll, afterAll } from '@jest/globals';
import { ApolloServer } from '@apollo/server';
import { ObjectId } from 'bson';
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from './utils';

/** Hand-picked related incidents stay two-way. SEE: updateRelatedIncidentsReciprocal in server/fields/common.ts */

const incident = (incident_id: number, editor_similar_incidents: number[] = [], editor_dissimilar_incidents: number[] = []) => ({
    incident_id,
    title: `Incident ${incident_id}`,
    description: `Description ${incident_id}`,
    date: '2024-01-01',
    editor_notes: '',
    editors: [],
    reports: [],
    flagged_dissimilar_incidents: [],
    nlp_similar_incidents: [],
    editor_similar_incidents,
    editor_dissimilar_incidents,
    'Alleged deployer of AI system': [],
    'Alleged developer of AI system': [],
    'Alleged harmed or nearly harmed parties': [],
    implicated_systems: [],
});

const UPDATE = `mutation ($filter: IncidentFilterType!, $update: IncidentUpdateType!) {
    updateOneIncident(filter: $filter, update: $update) { incident_id }
}`;

describe('Related incidents', () => {

    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    const lists = async () => Object.fromEntries((await getCollection('aiidprod', 'incidents').find({}).sort({ incident_id: 1 }).toArray())
        .map((i) => [i.incident_id, { similar: i.editor_similar_incidents, dissimilar: i.editor_dissimilar_incidents }]));

    const save = (incident_id: number, editor_similar_incidents: number[], editor_dissimilar_incidents: number[]) => makeRequest(url, {
        query: UPDATE,
        variables: { filter: { incident_id: { EQ: incident_id } }, update: { set: { editor_similar_incidents, editor_dissimilar_incidents } } },
    });

    const seed = () => seedFixture({
        customData: { users: [{ userId: 'editor1', roles: ['incident_editor'] }] },
        aiidprod: {
            // 2 and 3 are already linked to each other; 4 is marked not similar to 1.
            incidents: [incident(1, [], [4]), incident(2, [3]), incident(3, [2]), incident(4, [], [1])],
            submissions: [],
            reports: [],
        },
        history: { incidents: [] },
    });

    it('adds the incident to the other side without erasing the links it already has', async () => {

        await seed();

        mockSession('editor1');

        const response = await save(1, [2, 4], [3]);

        expect(response.body.errors).toBeUndefined();

        expect(await lists()).toEqual({
            1: { similar: [2, 4], dissimilar: [3] },
            2: { similar: [3, 1], dissimilar: [] },
            3: { similar: [2], dissimilar: [1] },
            // Moved from not similar to similar.
            4: { similar: [1], dissimilar: [] },
        });
    });

    it('removes a link from the other side when it is removed', async () => {

        await seed();

        mockSession('editor1');

        await save(1, [2, 4], [3]);

        await save(1, [2], []);

        expect(await lists()).toEqual({
            1: { similar: [2], dissimilar: [] },
            2: { similar: [3, 1], dissimilar: [] },
            3: { similar: [2], dissimilar: [] },
            4: { similar: [], dissimilar: [] },
        });
    });

    it('links a new incident promoted from a submission both ways', async () => {

        await seed();

        await getCollection('aiidprod', 'submissions').insertOne({
            _id: new ObjectId('5f8f4b3b9b3e6f001f3b3b3b'),
            title: 'Submission',
            editor_similar_incidents: [2],
            editor_dissimilar_incidents: [3],
        });

        mockSession('editor1');

        const response = await makeRequest(url, {
            query: `mutation ($input: PromoteSubmissionToReportInput!) { promoteSubmissionToReport(input: $input) { incident_ids } }`,
            variables: { input: { submission_id: '5f8f4b3b9b3e6f001f3b3b3b', is_incident_report: true, incident_ids: [] } },
        });

        expect(response.body.errors).toBeUndefined();

        const { 2: two, 3: three } = await lists();

        expect(two.similar).toEqual([3, 5]);

        expect(three.dissimilar).toEqual([5]);
    });
});
