import { expect, jest, it } from '@jest/globals';
import { ApolloServer } from "@apollo/server";
import { getCollection, makeRequest, mockSession, seedFixture, startTestServer } from "./utils";
import * as context from '../context';

describe(`Reports`, () => {
    let server: ApolloServer, url: string;

    beforeAll(async () => {
        ({ server, url } = await startTestServer());
    });

    afterAll(async () => {
        await server?.stop();
    });


    it(`Flag report`, async () => {

        const mutationData = {
            query: `
                mutation($reportNumber: Int!, $input: Boolean!) {
                    flagReport(report_number: $reportNumber, input: $input) {
                        report_number
                        flag
                        date_modified
                    }
                }
                    `,
            variables: {

                "reportNumber": 1,
                "input": true
            }
        };


        await seedFixture({
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: [],
                    }
                ],
            },
            aiidprod: {
                reports: [
                    {
                        report_number: 1,
                        flag: false
                    }
                ]
            }
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            flagReport: {
                report_number: 1,
                flag: true,
                date_modified: expect.any(String),
            }
        })
    });

    it(`Update reports translations`, async () => {

        // This mutation updates the Spanish translation of a report and returns the Spanish and French translations
        const mutationData = {
            query: `
               mutation (
                    $input: UpdateOneReportTranslationInput!
                    $languages: [String!]!
                ) {
                updateOneReportTranslation(input: $input) {
                    translations(languages: $languages) {
                        title
                        text
                        plain_text
                        language
                    }
                }
            }`,
            variables: {
                input: {
                    language: "es",
                    plain_text: "this is plain text in spanish",
                    report_number: 1,
                    text: "this is the text in spanish",
                    title: "this is the title in spanish"
                },
                languages: ["es", "fr"]
            }
        };


        await seedFixture({
            translations: {
                reports: [],
            },
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: ['incident_editor'],
                    }
                ],
            },
            aiidprod: {
                reports: [
                    {
                        report_number: 1,
                        flag: false
                    }
                ]
            }
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            updateOneReportTranslation: {
                translations: [
                    {
                        language: "es",
                        title: "this is the title in spanish",
                        text: "this is the text in spanish",
                        plain_text: "this is plain text in spanish",
                    },
                    {
                        language: "fr",
                        title: null,
                        text: null,
                        plain_text: null,
                    },
                ]
            }
        })
    });

    const updateReportTranslation = (input: Record<string, unknown>) => makeRequest(url, {
        query: `
            mutation ($input: UpdateOneReportTranslationInput!) {
                updateOneReportTranslation(input: $input) {
                    report_number
                }
            }`,
        variables: { input },
    });

    it(`Refuses a report translation whose title or text is blank`, async () => {

        await seedFixture({
            translations: { reports: [] },
            customData: { users: [{ userId: "123", roles: ['incident_editor'] }] },
            aiidprod: { reports: [{ report_number: 1, flag: false }] },
        });

        mockSession('123');

        // The edit page used to save the empty fields it shows for a missing translation
        const response = await updateReportTranslation({
            report_number: 1, language: "es", title: "", text: "  ", plain_text: "",
        });

        expect(response.body.errors[0]).toMatchObject({
            message: 'A translation needs a non-empty title and text',
            extensions: { code: 'BAD_USER_INPUT' },
        });

        expect(await getCollection('translations', 'reports').countDocuments()).toBe(0);
    });

    it(`Keeps a pending re-translation when a report translation is saved without dirty`, async () => {

        await seedFixture({
            translations: {
                reports: [{
                    report_number: 1, language: "es", title: "título", text: "texto", plain_text: "texto", dirty: true,
                }],
            },
            customData: { users: [{ userId: "123", roles: ['incident_editor'] }] },
            aiidprod: { reports: [{ report_number: 1, flag: false }] },
        });

        mockSession('123');

        const response = await updateReportTranslation({
            report_number: 1, language: "es", title: "título nuevo", text: "texto", plain_text: "texto",
        });

        expect(response.body.errors).toBeUndefined();

        const translation = await getCollection('translations', 'reports').findOne({ report_number: 1, language: "es" });

        expect(translation).toMatchObject({ title: "título nuevo", dirty: true });
    });

    it(`Links a new variant to its incident and leaves other reports where they are`, async () => {

        // The report numbers were passed as the incident ids and vice versa, so the
        // variant was never linked, and the report numbered like the incident was
        // unlinked from its own incident.
        await seedFixture({
            customData: {
                users: [{ userId: "123", roles: [] }],
            },
            aiidprod: {
                incidents: [
                    { incident_id: 1, reports: [2] },
                    { incident_id: 2, reports: [1] },
                ],
                reports: [
                    { report_number: 1, title: "Report 1", url: "https://example.com/1", source_domain: "example.com" },
                    { report_number: 2, title: "Report 2", url: "https://example.com/2", source_domain: "example.com" },
                ],
            }
        });

        mockSession('123');

        const response = await makeRequest(url, {
            query: `
                mutation ($input: CreateVariantInput!) {
                    createVariant(input: $input) {
                        incident_id
                        report_number
                    }
                }`,
            variables: {
                input: {
                    incidentId: 2,
                    variant: { date_published: "2024-01-01", text: "Some text larger than 80 characters" },
                },
            },
        });

        expect(response.body.data).toMatchObject({ createVariant: { incident_id: 2, report_number: 3 } });

        const incidents = getCollection('aiidprod', 'incidents');

        expect((await incidents.findOne({ incident_id: 2 }))?.reports).toEqual([1, 3]);
        expect((await incidents.findOne({ incident_id: 1 }))?.reports).toEqual([2]);
    });

    it(`Create a variant`, async () => {

        const mutationData = {
            query: `
                mutation ($input: CreateVariantInput!) {
                    createVariant(input: $input) {
                        incident_id
                        report_number
                    }
                }
                    `,
            variables: {
                input: {
                    incidentId: 1,
                    variant: {
                        date_published: "2024-01-01",
                        inputs_outputs: ["input output 1", "input output 2"],
                        submitters: ["Test"],
                        text: "Some text larger than 80 characters"
                    }
                }
            }
        };


        await seedFixture({
            customData: {
                users: [
                    {
                        userId: "123",
                        roles: [],
                    }
                ],
            },
            aiidprod: {
                incidents: [
                    {
                        incident_id: 1,
                        reports: [1]
                    }
                ],
                reports: [
                    {
                        report_number: 1,
                        flag: false
                    }
                ]
            }
        });


        mockSession('123');

        const response = await makeRequest(url, mutationData);

        expect(response.body.data).toMatchObject({
            createVariant: {
                report_number: 2,
                incident_id: 1,
            }
        })
    });

    it(`Refuses a variant whose date_published is not a date`, async () => {

        await seedFixture({
            customData: { users: [{ userId: "123", roles: [] }] },
            aiidprod: {
                incidents: [{ incident_id: 1, reports: [1] }],
                reports: [{ report_number: 1, flag: false }],
            }
        });

        mockSession('123');

        const response = await makeRequest(url, {
            query: `
                mutation ($input: CreateVariantInput!) {
                    createVariant(input: $input) {
                        incident_id
                        report_number
                    }
                }
            `,
            variables: {
                input: {
                    incidentId: 1,
                    variant: {
                        date_published: "not a date",
                        submitters: ["Test"],
                        text: "Some text larger than 80 characters",
                    }
                }
            }
        });

        expect(response.body.errors[0]).toMatchObject({
            message: 'date_published is not a valid date: not a date',
            extensions: { code: 'BAD_USER_INPUT' },
        });

        // Nothing was stored: a NaN epoch_date_published would break every list of reports (Sentry AIID-33)
        const reports = await getCollection('aiidprod', 'reports').find({}).toArray();

        expect(reports.map((report) => report.report_number)).toEqual([1]);

        const incident = await getCollection('aiidprod', 'incidents').findOne({ incident_id: 1 });

        expect(incident?.reports).toEqual([1]);
    });
});
