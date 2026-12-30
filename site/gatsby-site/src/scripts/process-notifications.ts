import { UserCacheManager } from "../../server/fields/userCacheManager";
import config from "../../server/config";
import { Context, DBEntity, DBIncident, DBNotification, DBReport, DBSubscription, NotificationTypes } from "../../server/interfaces";
import { Collection, MongoClient } from "mongodb";
import { SendBulkEmailParams, sendBulkEmails } from "../../server/emails";
import { markNotificationsAsProcessed, markNotificationsAsNotProcessed } from '../utils/notificationUtils';
import { isNotifiableIssueReport } from "../../server/fields/common";
import { isRealImage } from "../../server/incidentImage";

const buildEntityList = (allEntities: DBEntity[], entityIds: string[] = []) => {
    const entityNames = entityIds.map((entityId: string) => {
        const entity = allEntities.find((entity) => entity.entity_id === entityId);
        return entity ? `<a href="${config.SITE_URL}/entities/${entity.entity_id}">${entity.name}</a>` : '';
    });

    if (entityNames.length < 3) { return entityNames.join(' and '); }

    return `${entityNames.slice(0, - 1).join(', ')}, and ${entityNames[entityNames.length - 1]}`;
}

const DEFAULT_NOTIFICATION_SUBJECT = 'AI Incident Database Notifications';

const DESCRIPTION_MAX_LENGTH = 500;

// Keep one verbose incident from dominating the digest.
const truncate = (text?: string | null, max = DESCRIPTION_MAX_LENGTH): string | undefined => {
    if (!text) return undefined;
    return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
};

// Render stored dates (e.g. "2024-01-01") as "January 1, 2024".
const formatIncidentDate = (date?: string | Date | null): string | undefined => {
    if (!date) return undefined;
    const parsed = new Date(date);
    if (isNaN(parsed.getTime())) return typeof date === 'string' ? date : undefined;
    return parsed.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
};

interface NewIncidentEntry {
    incidentId: string;
    incidentTitle: string;
    incidentUrl: string;
    incidentDescription?: string;
    incidentDate?: string;
    reportImageUrl?: string;
    editorNotes?: string;
    developers: string;
    deployers: string;
    entitiesHarmed: string;
    implicatedSystems: string;
}

interface EntityEventEntry extends NewIncidentEntry {
    entityName: string;
    entityUrl: string;
    isUpdate: boolean;
}

interface IncidentUpdateEntry {
    incidentId: string;
    incidentTitle: string;
    incidentUrl: string;
    reportUrl?: string;
    reportTitle?: string;
    reportAuthor?: string;
}

// A newly published issue report, listed apart from incidents. SEE: #4123
interface IssueReportEntry {
    reportNumber: string;
    reportTitle: string;
    reportUrl: string;
    reportDescription?: string;
    reportDate?: string;
    reportSource?: string;
    reportImageUrl?: string;
}

interface SubmissionPromotedEntry {
    incidentId: string;
    incidentTitle: string;
    incidentUrl: string;
    incidentDescription?: string;
    incidentDate?: string;
    reportImageUrl?: string;
}

interface UserDigest {
    newIncidents: NewIncidentEntry[];
    newIssueReports: IssueReportEntry[];
    entityEvents: EntityEventEntry[];
    incidentUpdates: IncidentUpdateEntry[];
    submissionsPromoted: SubmissionPromotedEntry[];
}

const emptyDigest = (): UserDigest => ({
    newIncidents: [],
    newIssueReports: [],
    entityEvents: [],
    incidentUpdates: [],
    submissionsPromoted: [],
});

const pluralize = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

// A per-recipient subject summarizing the digest,
// e.g. "AI Incident Database: 2 new incidents, 1 incident update".
const buildNotificationSubject = (digest: UserDigest): string => {
    const parts: string[] = [];
    if (digest.newIncidents.length) parts.push(pluralize(digest.newIncidents.length, 'new incident'));
    if (digest.newIssueReports.length) parts.push(pluralize(digest.newIssueReports.length, 'new issue report'));
    if (digest.entityEvents.length) parts.push(pluralize(digest.entityEvents.length, 'entity update'));
    if (digest.incidentUpdates.length) parts.push(pluralize(digest.incidentUpdates.length, 'incident update'));
    if (digest.submissionsPromoted.length) parts.push(pluralize(digest.submissionsPromoted.length, 'approved submission'));
    return parts.length > 0 ? `AI Incident Database: ${parts.join(', ')}` : DEFAULT_NOTIFICATION_SUBJECT;
};

const incidentToNewIncidentEntry = (incident: DBIncident, allEntities: DBEntity[], reportImageUrl?: string): NewIncidentEntry => ({
    incidentId: `${incident.incident_id}`,
    incidentTitle: incident.title,
    incidentUrl: `${config.SITE_URL}/cite/${incident.incident_id}`,
    incidentDescription: truncate(incident.description),
    incidentDate: formatIncidentDate(incident.date),
    reportImageUrl,
    editorNotes: incident.editor_notes ?? undefined,
    developers: buildEntityList(allEntities, incident['Alleged developer of AI system']),
    deployers: buildEntityList(allEntities, incident['Alleged deployer of AI system']),
    entitiesHarmed: buildEntityList(allEntities, incident['Alleged harmed or nearly harmed parties']),
    implicatedSystems: buildEntityList(allEntities, incident.implicated_systems),
});

const reportToIssueReportEntry = (report: DBReport): IssueReportEntry => ({
    reportNumber: `${report.report_number}`,
    reportTitle: report.title,
    reportUrl: `${config.SITE_URL}/reports/${report.report_number}`,
    reportDescription: truncate(report.description || report.plain_text),
    reportDate: formatIncidentDate(report.date_published),
    reportSource: report.source_domain || undefined,
    reportImageUrl: report.image_url || undefined,
});

export const processNotifications = async () => {

    const userCacheManager = new UserCacheManager();

    userCacheManager.clearUsersCache();

    const client = new MongoClient(config.API_MONGODB_CONNECTION_STRING);

    const context: Context = { client, user: null, req: {} as any };

    const notificationsCollection: Collection<DBNotification> = context.client.db('customData').collection<DBNotification>("notifications");
    const subscriptionsCollection = context.client.db('customData').collection<DBSubscription>("subscriptions");
    const incidentsCollection = context.client.db('aiidprod').collection<DBIncident>("incidents");
    const entitiesCollection = context.client.db('aiidprod').collection<DBEntity>("entities");
    const reportsCollection = context.client.db('aiidprod').collection<DBReport>("reports");

    const targetTypes: NotificationTypes[] = ['new-incidents', 'new-issue-report', 'entity', 'new-report-incident', 'incident-updated', 'submission-promoted'];

    const pendingNotifications = await notificationsCollection.find({
        processed: false,
        type: { $in: targetTypes },
    }).toArray();

    if (pendingNotifications.length === 0) {
        console.log('Process Pending Notifications: No pending notifications to process.');
        return 0;
    }

    // Resolve everything we'll need up-front so the per-user loop is pure aggregation.
    const incidentIds = [...new Set(
        pendingNotifications.map(n => n.incident_id).filter((id): id is number => typeof id === 'number')
    )];
    const reportNumbers = [...new Set(
        pendingNotifications.map(n => n.report_number).filter((n): n is number => typeof n === 'number')
    )];

    const [allEntities, incidents, reports, newIncidentsSubs] = await Promise.all([
        entitiesCollection.find({}).toArray(),
        incidentIds.length > 0
            ? incidentsCollection.find({ incident_id: { $in: incidentIds } }).toArray()
            : Promise.resolve([] as DBIncident[]),
        reportNumbers.length > 0
            ? reportsCollection.find({ report_number: { $in: reportNumbers } }).toArray()
            : Promise.resolve([] as DBReport[]),
        subscriptionsCollection.find({ type: 'new-incidents' }).toArray(),
    ]);

    const incidentById = new Map<number, DBIncident>(incidents.map(i => [i.incident_id!, i]));
    const reportByNumber = new Map<number, DBReport>(reports.map(r => [r.report_number!, r]));
    const entityById = new Map<string, DBEntity>(allEntities.map(e => [e.entity_id!, e]));

    const entityIdsTouched = [...new Set(
        pendingNotifications
            .filter(n => n.type === 'entity' && n.entity_id)
            .map(n => n.entity_id as string)
    )];
    const incidentIdsTouchedForUpdates = [...new Set(
        pendingNotifications
            .filter(n => n.type === 'new-report-incident' || n.type === 'incident-updated')
            .map(n => n.incident_id)
            .filter((id): id is number => typeof id === 'number')
    )];

    // The lead image for each incident card comes from the incident's first report.
    const firstReportNumbers = [...new Set(
        incidents.map(i => i.reports?.[0]).filter((n): n is number => typeof n === 'number')
    )];

    const [entitySubs, incidentSubs, firstReports] = await Promise.all([
        entityIdsTouched.length > 0
            ? subscriptionsCollection.find({ type: 'entity', entityId: { $in: entityIdsTouched } }).toArray()
            : Promise.resolve([] as DBSubscription[]),
        incidentIdsTouchedForUpdates.length > 0
            ? subscriptionsCollection.find({ type: 'incident', incident_id: { $in: incidentIdsTouchedForUpdates } }).toArray()
            : Promise.resolve([] as DBSubscription[]),
        firstReportNumbers.length > 0
            ? reportsCollection.find({ report_number: { $in: firstReportNumbers } }).toArray()
            : Promise.resolve([] as DBReport[]),
    ]);

    const firstReportByNumber = new Map<number, DBReport>(firstReports.map(r => [r.report_number!, r]));
    const imageForIncident = (incident: DBIncident): string | undefined => {
        // The incident's own image first. SEE: server/incidentImage.ts
        if (isRealImage(incident.image_url)) return incident.image_url!;
        const firstReportNumber = incident.reports?.[0];
        if (typeof firstReportNumber !== 'number') return undefined;
        return (firstReportByNumber.get(firstReportNumber) ?? reportByNumber.get(firstReportNumber))?.image_url ?? undefined;
    };

    // Build the per-user digest by walking each pending notification.
    const digestByUser = new Map<string, UserDigest>();
    const includedNotifications: DBNotification[] = [];

    const ensureDigest = (userId: string): UserDigest => {
        let digest = digestByUser.get(userId);
        if (!digest) {
            digest = emptyDigest();
            digestByUser.set(userId, digest);
        }
        return digest;
    };

    // Track per-user dedupe so a single user doesn't see the same row twice when
    // multiple notifications fire for the same incident/entity event.
    const seenNewIncident = new Map<string, Set<number>>();
    const seenIssueReport = new Map<string, Set<number>>();
    const seenEntityEvent = new Map<string, Set<string>>();
    const seenIncidentUpdate = new Map<string, Set<string>>();
    const seenSubmission = new Map<string, Set<number>>();

    const dedupeAdd = <K>(map: Map<string, Set<K>>, userId: string, key: K): boolean => {
        let set = map.get(userId);
        if (!set) { set = new Set<K>(); map.set(userId, set); }
        if (set.has(key)) return false;
        set.add(key);
        return true;
    };

    for (const notification of pendingNotifications) {

        if (notification.type === 'new-incidents') {
            const incident = typeof notification.incident_id === 'number'
                ? incidentById.get(notification.incident_id)
                : undefined;
            if (!incident) continue;
            includedNotifications.push(notification);

            const entry = incidentToNewIncidentEntry(incident, allEntities, imageForIncident(incident));
            for (const sub of newIncidentsSubs) {
                if (dedupeAdd(seenNewIncident, sub.userId, incident.incident_id!)) {
                    ensureDigest(sub.userId).newIncidents.push(entry);
                }
            }

        } else if (notification.type === 'new-issue-report') {
            const report = typeof notification.report_number === 'number'
                ? reportByNumber.get(notification.report_number)
                : undefined;

            // Marked processed even when skipped: a report deleted, made quiet, or linked to an
            // incident since it was published is no longer a new issue report.
            includedNotifications.push(notification);
            if (!report || !isNotifiableIssueReport(report)) continue;

            // Issue reports go to the same subscribers as new incidents.
            const entry = reportToIssueReportEntry(report);
            for (const sub of newIncidentsSubs) {
                if (dedupeAdd(seenIssueReport, sub.userId, report.report_number)) {
                    ensureDigest(sub.userId).newIssueReports.push(entry);
                }
            }

        } else if (notification.type === 'entity') {
            const incident = typeof notification.incident_id === 'number'
                ? incidentById.get(notification.incident_id)
                : undefined;
            const entity = notification.entity_id ? entityById.get(notification.entity_id) : undefined;
            if (!incident || !entity) continue;
            includedNotifications.push(notification);

            const subs = entitySubs.filter(s => s.entityId === entity.entity_id);
            const base = incidentToNewIncidentEntry(incident, allEntities, imageForIncident(incident));
            const entry: EntityEventEntry = {
                ...base,
                entityName: entity.name,
                entityUrl: `${config.SITE_URL}/entities/${entity.entity_id}`,
                isUpdate: !!notification.isUpdate,
            };
            const dedupeKey = `${entity.entity_id}:${incident.incident_id}:${entry.isUpdate ? 'u' : 'n'}`;
            for (const sub of subs) {
                if (dedupeAdd(seenEntityEvent, sub.userId, dedupeKey)) {
                    ensureDigest(sub.userId).entityEvents.push(entry);
                }
            }

        } else if (notification.type === 'new-report-incident' || notification.type === 'incident-updated') {
            const incident = typeof notification.incident_id === 'number'
                ? incidentById.get(notification.incident_id)
                : undefined;
            if (!incident) continue;
            includedNotifications.push(notification);

            const subs = incidentSubs.filter(s => s.incident_id === incident.incident_id);
            const newReport = typeof notification.report_number === 'number'
                ? reportByNumber.get(notification.report_number)
                : undefined;

            const entry: IncidentUpdateEntry = {
                incidentId: `${incident.incident_id}`,
                incidentTitle: incident.title,
                incidentUrl: `${config.SITE_URL}/cite/${incident.incident_id}`,
                reportUrl: newReport
                    ? `${config.SITE_URL}/cite/${incident.incident_id}#r${newReport.report_number}`
                    : undefined,
                reportTitle: newReport?.title,
                reportAuthor: newReport?.authors?.[0] ?? undefined,
            };
            const dedupeKey = `${incident.incident_id}:${notification.type}:${notification.report_number ?? ''}`;
            for (const sub of subs) {
                if (dedupeAdd(seenIncidentUpdate, sub.userId, dedupeKey)) {
                    ensureDigest(sub.userId).incidentUpdates.push(entry);
                }
            }

        } else if (notification.type === 'submission-promoted') {
            const incident = typeof notification.incident_id === 'number'
                ? incidentById.get(notification.incident_id)
                : undefined;
            const userId = notification.userId?.toString();
            if (!incident || !userId) continue;
            includedNotifications.push(notification);

            const entry: SubmissionPromotedEntry = {
                incidentId: `${incident.incident_id}`,
                incidentTitle: incident.title,
                incidentUrl: `${config.SITE_URL}/cite/${incident.incident_id}`,
                incidentDescription: truncate(incident.description),
                incidentDate: formatIncidentDate(incident.date),
                reportImageUrl: imageForIncident(incident),
            };
            if (dedupeAdd(seenSubmission, userId, incident.incident_id!)) {
                ensureDigest(userId).submissionsPromoted.push(entry);
            }
        }
    }

    if (digestByUser.size === 0) {
        // Mark everything we picked up as processed (subscribers may have unsubscribed,
        // referenced incidents/entities may be missing, etc.) — there's nothing to send.
        await markNotificationsAsProcessed(notificationsCollection, includedNotifications);
        console.log('Process Pending Notifications: No recipients matched any pending notifications.');
        return includedNotifications.length;
    }

    const userIds = [...digestByUser.keys()];
    const resolvedRecipients = await userCacheManager.getAndCacheRecipients(userIds, context);
    const recipients = resolvedRecipients
        .filter(r => digestByUser.has(r.userId))
        .map(r => {
            const digest = digestByUser.get(r.userId)!;
            return {
                email: r.email,
                userId: r.userId,
                subject: buildNotificationSubject(digest),
                dynamicData: digest,
            };
        });

    if (recipients.length === 0) {
        await markNotificationsAsProcessed(notificationsCollection, includedNotifications);
        console.log('Process Pending Notifications: No deliverable recipients.');
        return includedNotifications.length;
    }

    // Mark first so concurrent runs don't double-send; revert on send failure.
    await markNotificationsAsProcessed(notificationsCollection, includedNotifications);

    try {
        const params: SendBulkEmailParams = {
            recipients,
            subject: DEFAULT_NOTIFICATION_SUBJECT,
            templateId: 'Notifications',
        };
        await sendBulkEmails(params);
    } catch (error: any) {
        await markNotificationsAsNotProcessed(notificationsCollection, includedNotifications);
        error.message = `[Process Pending Notifications]: ${error.message}`;
        throw error;
    }

    // The bulk endpoint only acknowledges receipt (HTTP 202); it does not confirm delivery,
    // so report what we actually know — how many emails were handed off to MailerSend — rather
    // than implying they were delivered. Confirm actual delivery in the MailerSend dashboard.
    console.log(`Process Pending Notifications: ${includedNotifications.length} notifications digested into ${recipients.length} email(s) submitted to MailerSend (delivery not confirmed by this run).`);

    return includedNotifications.length;
}

export const run = async () => {
    try {
        await processNotifications();
        console.log('Process Pending Notifications: Completed.');
        process.exit(0);
    } catch (error: any) {
        console.error(error);
        process.exit(1);
    }
}

if (require.main === module) {

    run();
}
