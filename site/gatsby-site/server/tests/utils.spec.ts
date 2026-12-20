import { expect, jest, it } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { makeRequest, mockSession, seedFixture, startTestServer } from "./utils";
import * as context from '../context';

describe(`Utils`, () => {
    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    it(`Should return invalid linked id error - insertOne`, async () => {

        const mutationData = {
            query: `
                mutation($data: IncidentInsertType!) {
                    insertOneIncident(data: $data) {
                        incident_id
                        reports {
                        report_number
                        }
                    }
                }
                    `,
            variables: {
                "data": {
                    "incident_id": 9999,
                    "AllegedDeployerOfAISystem": {
                        "link": [
                            "entity-1"
                        ]
                    },
                    "reports": {
                        "link": [
                            1
                        ]
                    },
                    "date": "2029-01-01",
                    "title": "Test",
                    "editor_notes": "",
                    "flagged_dissimilar_incidents": [],
                    "date_modified": "2029-01-01T00:00:00.000Z"
                }
            }

        };

        await seedFixture({
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: ['admin'],
                    }
                ],
            },
            // What this test asserts is that linking to an id that does not exist
            // fails, so `entity-1` and report 1 must be absent. Seeding both
            // collections empty states that requirement instead of inheriting it
            // from whichever suite happened to run first: the Jest suites share one
            // database (see the TODO in jest.config.ts), so without this the result
            // depends on execution order.
            aiidprod: {
                entities: [],
                reports: [],
            },
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            insertOneIncident: null,
        });
        expect(response.body.errors).toMatchObject([{
            "extensions": {
                "code": "INTERNAL_SERVER_ERROR",
            },
            "message": "Invalid linked ids: AllegedDeployerOfAISystem -> [entity-1]",
            "path": [
                "insertOneIncident",
            ],
        }]);
    });

    it(`Stores an id listed twice once - insertOne`, async () => {

        // Two entity names that only differ in case share an id (Sentry AIID-DN)
        await seedFixture({
            customData: { users: [{ userId: "123", roles: ['admin'] }] },
            aiidprod: {
                entities: [
                    { entity_id: 'turnitin', name: 'Turnitin' },
                    { entity_id: 'ai-text-detection-system-developers', name: 'AI text detection system developers' },
                ],
                reports: [{ report_number: 1 }],
                incidents: [],
            },
        });

        mockSession('123');

        const response = await makeRequest(url, {
            query: `
                mutation($data: IncidentInsertType!) {
                    insertOneIncident(data: $data) {
                        incident_id
                        AllegedDeveloperOfAISystem {
                            entity_id
                        }
                    }
                }
            `,
            variables: {
                data: {
                    incident_id: 9999,
                    AllegedDeveloperOfAISystem: {
                        link: ['turnitin', 'ai-text-detection-system-developers', 'ai-text-detection-system-developers'],
                    },
                    reports: { link: [1] },
                    date: "2029-01-01",
                    title: "Test",
                    editor_notes: "",
                    flagged_dissimilar_incidents: [],
                    date_modified: "2029-01-01T00:00:00.000Z",
                },
            },
        });

        expect(response.body.errors).toBeUndefined();

        expect(response.body.data.insertOneIncident.AllegedDeveloperOfAISystem).toEqual([
            { entity_id: 'turnitin' },
            { entity_id: 'ai-text-detection-system-developers' },
        ]);
    });

    // TODO: add insertMany tests once classifications are migrated to the new schema

    it(`Should return invalid linked id error - updateMany`, async () => {

        const mutationData = {
            query: `
                mutation($filter: IncidentFilterType!, $update: IncidentUpdateType!) {
                    updateManyIncidents(filter: $filter, update: $update) {
                        matchedCount
                        modifiedCount
                    }
                }
                    `,
            variables: {
                "update": {
                    "set": {
                        "incident_id": 9999,
                        "reports": {
                            "link": [
                                45
                            ]
                        },
                        "date": "2029-01-01",
                        "title": "Test"
                    }
                },
                "filter": {
                    "reports": {
                        "EQ": 1
                    }
                }
            }
        };

        await seedFixture({
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: ['admin'],
                    }
                ],
            },
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            updateManyIncidents: null,
        });
        expect(response.body.errors).toMatchObject([{
            "extensions": {
                "code": "INTERNAL_SERVER_ERROR",
            },
            "message": "Invalid linked ids: reports -> [45]",
            "path": [
                "updateManyIncidents",
            ],
        }]);
    });

    it(`Should return invalid linked id error - updateOne`, async () => {

        const mutationData = {
            query: `
                mutation($filter: SubmissionFilterType!, $update: SubmissionUpdateType!) {
                    updateOneSubmission(filter: $filter, update: $update) {
                        _id
                        user {
                        userId
                        }
                    }
                }
                    `,
            variables: {
                "filter": { "_id": { "EQ": "66be58a854065d58fd99dbdb" } },
                "update": {
                    "set": {
                        "user": {
                            "link": "2"
                        }
                    }
                }
            }
        };

        await seedFixture({
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: ['admin'],
                    }
                ],
            },
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            updateOneSubmission: null,
        });
        expect(response.body.errors).toMatchObject([{
            "extensions": {
                "code": "INTERNAL_SERVER_ERROR",
            },
            "message": "Invalid linked id: user -> 2",
            "path": [
                "updateOneSubmission",
            ],
        }]);
    });

    // TODO: add upsertOne tests once classifications are migrated to the new schema
});
