import { expect, it } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from "./utils";

describe(`Candidates`, () => {
    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });

    const seed = () => seedFixture({
        customData: {
            users: [
                { userId: 'subscriber1', roles: ['subscriber'] },
                { userId: 'editor1', roles: ['incident_editor'] },
                { userId: 'admin1', roles: ['admin'] },
            ],
        },
        aiidprod: {
            candidates: [],
        },
    });

    const insertCandidate = {
        query: `
            mutation ($data: CandidateInsertType!) {
                insertOneCandidate(data: $data) {
                    url
                }
            }
        `,
        variables: {
            data: {
                url: 'https://example.com/article',
                title: 'An article',
                date_published: '2026-12-01',
                match: true,
            },
        },
    };

    it.each(['subscriber1', 'editor1'])(`Should not let %s add a candidate`, async (userId) => {

        await seed();

        mockSession(userId);

        const response = await makeRequest(url, insertCandidate);

        expect(response.body.errors[0].message).toBe('not authorized');
        expect(await getCollection('aiidprod', 'candidates').countDocuments()).toBe(0);
    });

    it(`Should let an admin add a candidate`, async () => {

        await seed();

        mockSession('admin1');

        const response = await makeRequest(url, insertCandidate);

        expect(response.body.errors).toBeUndefined();
        expect(response.body.data.insertOneCandidate).toEqual({ url: 'https://example.com/article' });
        expect(await getCollection('aiidprod', 'candidates').countDocuments()).toBe(1);
    });
});
