import { AnyBulkWriteOperation, MongoClient } from "mongodb";
import { Context, DBIncident, DBIncidentHistory, DBNotification, DBReport, DBReportHistory } from "../interfaces";
import _ from "lodash";
import { GraphQLError } from "graphql";

/**
 * Seconds since 1970 for a report date, refusing anything that is not a date.
 *
 * `epoch_date_published` and `epoch_date_submitted` are non-null Ints, so a report stored with
 * NaN in either one breaks every query that lists it ("Int cannot represent non-integer value:
 * NaN", Sentry AIID-33), for example the variants table.
 */
export const toUnixTime = (date: string | Date, field: string): number => {

    const time = new Date(date).getTime();

    if (!Number.isFinite(time)) {

        throw new GraphQLError(`${field} is not a valid date: ${date}`, { extensions: { code: 'BAD_USER_INPUT' } });
    }

    return Math.floor(time / 1000);
}

/**
 * Refuses a translation with a blank field. The translation job counts any stored translation as
 * done, so a blank one is never replaced, and the database integrity tests fail on it.
 */
export const assertTranslationFilled = (input: Record<string, unknown>, fields: string[]) => {

    const blank = fields.filter((field) => typeof input[field] !== 'string' || !(input[field] as string).trim());

    if (blank.length > 0) {

        throw new GraphQLError(`A translation needs a non-empty ${blank.join(' and ')}`, { extensions: { code: 'BAD_USER_INPUT' } });
    }
};

/**
 * The `dirty` flag to store with an edited translation. An edit that changed the source text
 * sends `dirty: true`; without a value the stored flag is kept, so an unrelated save does not
 * cancel a re-translation that is still pending.
 */
export const translationDirtyUpdate = (dirty: unknown) => (typeof dirty === 'boolean' ? { dirty } : {});

export const incidentEmbedding = (reports: Record<string, any>[]) => {
    reports = reports.filter((report) => report.embedding);
    return reports.length == 0
        ? null
        : {
            vector: reports
                .map((report) => report.embedding!.vector)
                .reduce(
                    (sum, vector) => vector!.map((component: number, i: number) => component + sum[i]),
                    Array(reports[0].embedding!.vector!.length).fill(0)
                )
                .map((component: number) => component / reports.length),

            from_reports: reports.map((report) => report.report_number),
        };
};

export const linkReportsToIncidents = async (client: MongoClient, report_numbers: number[], incident_ids: number[]) => {

    const incidentsCollection = client.db('aiidprod').collection("incidents");
    const reportsCollection = client.db('aiidprod').collection("reports");

    // unlink

    const exParentIncidents = await incidentsCollection.find({ reports: { $in: report_numbers } }).toArray();

    for (const incident of exParentIncidents) {

        const reports = await reportsCollection.find({ report_number: { $in: incident.reports.filter((number: number) => !report_numbers.includes(number)) } }).toArray();

        const embedding = incidentEmbedding(reports);

        const operation = embedding == null ? { $unset: { embedding: "" } } : { $set: { embedding } }

        await incidentsCollection.updateOne({ incident_id: incident.incident_id }, operation);
    }

    // @ts-ignore
    await incidentsCollection.updateMany({ reports: { $in: report_numbers } }, { $pull: { reports: { $in: report_numbers } } });


    // link

    if (incident_ids.length > 0) {

        await incidentsCollection.updateMany({ incident_id: { $in: incident_ids } }, { $addToSet: { reports: { $each: report_numbers } } });

        const parentIncidents = await incidentsCollection.find({ reports: { $in: report_numbers } }).toArray();

        for (const incident of parentIncidents) {

            const reports = await reportsCollection.find({ report_number: { $in: incident.reports } }).toArray();

            const embedding = incidentEmbedding(reports);

            const operation = embedding == null ? { $unset: { embedding: "" } } : { $set: { embedding } }

            await incidentsCollection.updateOne({ incident_id: incident.incident_id }, operation);
        }
    }

    //

    await reportsCollection.updateMany(
        {
            report_number: { $in: report_numbers },
            title: { $nin: [""] },
            url: { $nin: [""] },
            source_domain: { $nin: [""] },
        },
        {
            $set: { is_incident_report: incident_ids.length > 0 }
        }
    );
}

export interface UserAdminData {
    email?: string;
    creationDate?: Date;
    lastAuthenticationDate?: Date;
    disabled?: boolean;
    userId?: string;
}

// Whether a report counts as a new issue report in notification emails: an issue report that is
// not a variant (it has a title, URL, and source, the test new incident reports must pass) and is
// not quiet, since quiet reports are kept out of the homepage's Latest Reports. SEE: #4123
export const isNotifiableIssueReport = (report: Pick<DBReport, 'is_incident_report' | 'quiet' | 'title' | 'url' | 'source_domain'>): boolean =>
    !report.is_incident_report &&
    !report.quiet &&
    !!report.title && !!report.url && !!report.source_domain;

// Queues a newly published issue report for the update emails sent to new-incident subscribers
// and for the next AI Incident Briefing, the same two places a new incident goes.
export const createNotificationsOnNewIssueReport = async (report: Pick<DBReport, 'report_number' | 'is_incident_report' | 'quiet' | 'title' | 'url' | 'source_domain'>, context: Context): Promise<void> => {

    if (!isNotifiableIssueReport(report)) return;

    const notificationsCollection = context.client.db('customData').collection<DBNotification>("notifications");

    await notificationsCollection.insertMany([
        {
            type: 'new-issue-report',
            report_number: report.report_number,
            processed: false,
            created_at: new Date(),
        },
        {
            type: 'ai-briefing',
            report_number: report.report_number,
            processed: false,
            created_at: new Date(),
        },
    ]);
}

export const createNotificationsOnNewIncident = async (fullDocument: DBIncident, context: Context): Promise<void> => {

    const incidentId = fullDocument.incident_id;

    console.log(`New Incident #${incidentId}`);

    const notificationsCollection = context.client.db('customData').collection<DBNotification>("notifications");

    await notificationsCollection.insertOne({
        type: 'new-incidents',
        incident_id: incidentId,
        processed: false,
        created_at: new Date(),
    });

    await notificationsCollection.insertOne({
      type: 'ai-briefing',
      incident_id: incidentId,
      processed: false,
      created_at: new Date(),
    });

    const entityFields: (keyof DBIncident)[] = [
        'Alleged deployer of AI system',
        'Alleged developer of AI system',
        'Alleged harmed or nearly harmed parties',
        'implicated_systems'
    ];
    const entities: string[] = [];

    for (const field of entityFields) {
        if (fullDocument[field]) {
            for (const entityId of fullDocument[field]) {
                if (!entities.includes(entityId)) {
                    entities.push(entityId);
                }
            }
        }
    }

    for (const entityId of entities) {

        await notificationsCollection.insertOne({
            type: 'entity',
            incident_id: incidentId,
            entity_id: entityId,
            processed: false,
            created_at: new Date(),
        });
    }
}

function compareWithLodash(value: any, other: any): boolean | undefined {

    if (Array.isArray(value) && Array.isArray(other)) {

        return _.isEqual(_.sortBy(value), _.sortBy(other));
    }

    return undefined; // have lodash use its default comparison
}

export function hasRelevantUpdates(before: DBIncident, after: DBIncident): boolean {

    const monitoredFields: (keyof DBIncident | "embedding.vector" | "embedding.from_reports" | "tsne.x" | "tsne.y")[] = [
        "_id",
        "date",
        "description",
        "editor_notes",
        "title",
        "Alleged deployer of AI system",
        "Alleged developer of AI system",
        "Alleged harmed or nearly harmed parties",
        "reports",
        "editors",
        "embedding.vector",
        "embedding.from_reports",
        "tsne.x",
        "tsne.y",
        "editor_dissimilar_incidents",
        "editor_similar_incidents",
        "flagged_dissimilar_incidents",
        "nlp_similar_incidents",
        "implicated_systems"
    ];

    const hasMonitoredUpdates = monitoredFields.some((field) => {
        const beforeValue = _.get(before, field);
        const afterValue = _.get(after, field);
        return !_.isEqualWith(beforeValue, afterValue, compareWithLodash);
    });

    return hasMonitoredUpdates;
}

export const createNotificationsOnUpdatedIncident = async (fullDocument: DBIncident, fullDocumentBeforeChange: DBIncident, context: Context): Promise<void> => {

    const incidentId: number = fullDocument.incident_id;

    const notificationsCollection = context.client.db('customData').collection<DBNotification>("notifications");
    const reportsCollection = context.client.db('aiidprod').collection<DBReport>("reports");


    // TODO: make it work for multiple reports?
    const newReportNumber = _.difference(fullDocument.reports, fullDocumentBeforeChange.reports)[0];

    let notification: DBNotification | undefined;

    if (newReportNumber) {
        const newReport = await reportsCollection.findOne({ report_number: newReportNumber });

        // If the new Report is not a Variant > Insert a pending notification to process in the next build
        if (newReport &&
            newReport.title && newReport.title !== '' &&
            newReport.url && newReport.url !== '' &&
            newReport.source_domain && newReport.source_domain !== '') {

            // If there is a new Report > Insert a pending notification to process in the next build
            notification = {
                type: 'new-report-incident',
                incident_id: incidentId,
                report_number: newReportNumber,
                processed: false,
            };
        }
    } else {
        // If any other Incident field is updated > Insert a pending notification to process in the next build
        notification = { type: 'incident-updated', incident_id: incidentId, processed: false };
    }

    if (notification) {
        await notificationsCollection.updateOne(notification, { $set: notification }, { upsert: true });
    }


    const entityFields: (keyof DBIncident)[] = [
        'Alleged deployer of AI system',
        'Alleged developer of AI system',
        'Alleged harmed or nearly harmed parties',
        'implicated_systems'
    ];

    const entities: string[] = [];

    for (const field of entityFields) {
        const entitiesAdded: string[] = _.difference(fullDocument[field], fullDocumentBeforeChange[field]);

        for (const entity of entitiesAdded) {
            if (!entities.includes(entity)) {
                entities.push(entity);
            }
        }
    }

    for (const entityId of entities) {

        const notification: DBNotification = {
            type: 'entity',
            incident_id: incidentId,
            entity_id: entityId,
            isUpdate: true,
            processed: false,
        };
        await notificationsCollection.updateOne(notification, { $set: notification }, { upsert: true });
    }
}

export const logReportHistory = async (updated: DBReport, context: Context) => {

    const reportHistory: DBReportHistory = {
        ...updated,
        modifiedBy: context.user?.id ?? '',
        created_at: new Date(),
        _id: undefined,
    }

    const reportHistoryCollection = context.client.db('history').collection<DBReportHistory>("reports");

    await reportHistoryCollection.insertOne(reportHistory);
};

type RelatedIncidents = { editor_similar_incidents?: (number | null)[] | null, editor_dissimilar_incidents?: (number | null)[] | null };

/**
 * Keeps hand-picked related incidents two-way: when incident A lists B as similar (or not
 * similar), B lists A the same way, and a link removed from A is removed from B.
 *
 * Only this incident's entry in the other incidents' lists changes. The edit page used to replace
 * their whole lists with `[A]`, which erased every link they had to other incidents, so links saved
 * earlier seemed to disappear (#4096). Every link `after` lists is written again, which also repairs
 * links lost that way when an incident is saved.
 */
export const updateRelatedIncidentsReciprocal = async (client: MongoClient, incident_id: number, before: RelatedIncidents | null, after: RelatedIncidents) => {

    const ids = (list?: (number | null)[] | null) => new Set((list || []).filter((id): id is number => Number.isInteger(id) && id !== incident_id));

    const [similarBefore, dissimilarBefore] = [ids(before?.editor_similar_incidents), ids(before?.editor_dissimilar_incidents)];

    const [similar, dissimilar] = [ids(after.editor_similar_incidents), ids(after.editor_dissimilar_incidents)];

    const operations: AnyBulkWriteOperation<DBIncident>[] = [];

    const update = (ids: Iterable<number>, change: Record<string, unknown>) => {
        for (const id of ids) {
            operations.push({ updateOne: { filter: { incident_id: id }, update: change } });
        }
    };

    update(similar, { $addToSet: { editor_similar_incidents: incident_id }, $pull: { editor_dissimilar_incidents: incident_id } });

    update([...dissimilar].filter((id) => !similar.has(id)), { $addToSet: { editor_dissimilar_incidents: incident_id }, $pull: { editor_similar_incidents: incident_id } });

    update([...similarBefore, ...dissimilarBefore].filter((id) => !similar.has(id) && !dissimilar.has(id)), { $pull: { editor_similar_incidents: incident_id, editor_dissimilar_incidents: incident_id } });

    if (operations.length > 0) {
        await client.db('aiidprod').collection<DBIncident>('incidents').bulkWrite(operations, { ordered: false });
    }
};

export const logIncidentHistory = async (updated: DBIncident, context: Context) => {

    const incidentHistory: DBIncidentHistory = {
        ...updated,
        modifiedBy: context.user?.id ?? '',
        created_at: new Date(),
        _id: undefined,
    }

    const incidentHistoryCollection = context.client.db('history').collection<DBIncidentHistory>("incidents");

    await incidentHistoryCollection.insertOne(incidentHistory);
}
