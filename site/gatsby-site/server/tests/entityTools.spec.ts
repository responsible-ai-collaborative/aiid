import { expect, it, describe, beforeAll, afterAll } from '@jest/globals';
import { ApolloServer } from '@apollo/server';
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from './utils';

/** Renaming entities (#4067) and adding one to many incidents (#4093). SEE: server/shared/entities.ts */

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

const RENAME = `mutation ($entityId: String!, $name: String!) { renameEntity(entityId: $entityId, name: $name) { entity_id previous_entity_id name } }`;

const ADD = `mutation ($entityId: String!, $field: IncidentEntityField!, $incidentIds: [Int!]!) {
    addEntityToIncidents(entityId: $entityId, field: $field, incidentIds: $incidentIds) { added already missing }
}`;

describe('Entity tools', () => {

    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    const seed = () => seedFixture({
        customData: {
            users: [{ userId: 'editor1', roles: ['incident_editor'] }, { userId: 'reader1', roles: ['subscriber'] }],
            subscriptions: [{ type: 'entity', entityId: 'users-of-x', userId: 'reader1' }],
            notifications: [],
        },
        aiidprod: {
            entities: [
                { entity_id: 'users-of-x', name: 'Users of X', created_at: new Date('2024-01-01') },
                { entity_id: 'x', name: 'X' },
                { entity_id: 'openai', name: 'Openai' },
            ],
            entity_relationships: [{ sub: 'users-of-x', obj: 'x', is_symmetric: true, pred: 'related' }],
            entity_duplicates: [{ duplicate_entity_id: 'x-user-base', true_entity_id: 'users-of-x' }],
            incidents: [
                incident(1, { 'Alleged harmed or nearly harmed parties': ['users-of-x'] }),
                incident(2, { 'Alleged deployer of AI system': ['x'] }),
                incident(3),
            ],
            submissions: [{ title: 'A submission', harmed_parties: ['users-of-x'] }],
        },
        history: { incidents: [] },
    });

    describe('renaming', () => {

        it('moves the entity and every reference to the address its new name gives', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, { query: RENAME, variables: { entityId: 'users-of-x', name: ' X users ' } });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.renameEntity).toEqual({ entity_id: 'x-users', previous_entity_id: 'users-of-x', name: 'X users' });

            const entities = getCollection('aiidprod', 'entities');

            expect(await entities.findOne({ entity_id: 'users-of-x' })).toBeNull();

            expect(await entities.findOne({ entity_id: 'x-users' })).toMatchObject({ name: 'X users', created_at: new Date('2024-01-01') });

            expect((await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 }))!['Alleged harmed or nearly harmed parties']).toEqual(['x-users']);

            expect((await getCollection('aiidprod', 'submissions').findOne({}))!.harmed_parties).toEqual(['x-users']);

            expect(await getCollection('aiidprod', 'entity_relationships').findOne({})).toMatchObject({ sub: 'x-users', obj: 'x' });

            expect(await getCollection('customData', 'subscriptions').findOne({ userId: 'reader1' })).toMatchObject({ entityId: 'x-users' });

            // The old address, and an older one, lead to the new address.
            const duplicates = await getCollection('aiidprod', 'entity_duplicates').find({}, { projection: { _id: 0 } }).sort({ duplicate_entity_id: 1 }).toArray();

            expect(duplicates).toEqual([
                { duplicate_entity_id: 'users-of-x', true_entity_id: 'x-users' },
                { duplicate_entity_id: 'x-user-base', true_entity_id: 'x-users' },
            ]);
        });

        it('only changes the name when the address stays the same', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, { query: RENAME, variables: { entityId: 'openai', name: 'OpenAI' } });

            expect(response.body.data.renameEntity).toEqual({ entity_id: 'openai', previous_entity_id: 'openai', name: 'OpenAI' });

            expect(await getCollection('aiidprod', 'entity_duplicates').countDocuments({ duplicate_entity_id: 'openai' })).toBe(0);
        });

        it('refuses an address another entity holds, and allows going back to an old one', async () => {

            await seed();

            mockSession('editor1');

            const taken = await makeRequest(url, { query: RENAME, variables: { entityId: 'users-of-x', name: 'X' } });

            expect(taken.body.errors[0].message).toBe('The address /entities/x belongs to "X". Merge the two entities instead.');

            await makeRequest(url, { query: RENAME, variables: { entityId: 'users-of-x', name: 'X users' } });

            const back = await makeRequest(url, { query: RENAME, variables: { entityId: 'x-users', name: 'Users of X' } });

            expect(back.body.data.renameEntity.entity_id).toBe('users-of-x');

            const duplicates = await getCollection('aiidprod', 'entity_duplicates').find({}, { projection: { _id: 0 } }).sort({ duplicate_entity_id: 1 }).toArray();

            expect(duplicates).toEqual([
                { duplicate_entity_id: 'x-user-base', true_entity_id: 'users-of-x' },
                { duplicate_entity_id: 'x-users', true_entity_id: 'users-of-x' },
            ]);
        });

        it('is only for editors', async () => {

            await seed();

            mockSession('reader1');

            const response = await makeRequest(url, { query: RENAME, variables: { entityId: 'openai', name: 'OpenAI' } });

            expect(response.body.errors[0].message).toBe('not authorized');
        });
    });

    describe('adding to many incidents', () => {

        it('adds the entity where it is missing, with history, and reports the rest', async () => {

            await seed();

            mockSession('editor1');

            const response = await makeRequest(url, { query: ADD, variables: { entityId: 'x', field: 'deployer', incidentIds: [1, 2, 3, 99, 3] } });

            expect(response.body.errors).toBeUndefined();

            expect(response.body.data.addEntityToIncidents).toEqual({ added: [1, 3], already: [2], missing: [99] });

            const incidents = getCollection('aiidprod', 'incidents');

            for (const incident_id of [1, 3]) {

                const updated = await incidents.findOne({ incident_id });

                expect(updated!['Alleged deployer of AI system']).toEqual(['x']);

                expect(updated!.editors).toEqual(['editor1']);
            }

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: { $in: [1, 3] }, modifiedBy: 'editor1' })).toBe(2);

            expect(await getCollection('history', 'incidents').countDocuments({ incident_id: 2 })).toBe(0);
        });

        it('refuses an unknown entity, and non-editors', async () => {

            await seed();

            mockSession('editor1');

            const unknown = await makeRequest(url, { query: ADD, variables: { entityId: 'nobody', field: 'developer', incidentIds: [1] } });

            expect(unknown.body.errors[0].message).toBe('Entity not found: nobody');

            mockSession('reader1');

            const reader = await makeRequest(url, { query: ADD, variables: { entityId: 'x', field: 'developer', incidentIds: [1] } });

            expect(reader.body.errors[0].message).toBe('not authorized');
        });
    });
});
