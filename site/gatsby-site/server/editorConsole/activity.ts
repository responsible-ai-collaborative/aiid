import { MongoClient } from "mongodb";
import _ from "lodash";
import { checkWindow, db, ENTITY_FIELDS, getUserNames, idRange, savedAt } from "./common";

/**
 * Who changed what, from the incident and report history (SEE: logIncidentHistory and
 * logReportHistory in server/fields/common.ts): editor activity, the most edited records, and
 * what changed since the site was last built.
 *
 * Only incidents and reports keep a history, so changes to other collections aren't counted.
 *
 * Each entry is one of
 * - a creation: the record's first entry, saved within two minutes of its `created_at`;
 * - a link: an existing incident gaining the report of an accepted submission;
 * - an edit: anything else.
 *
 * A report is created by accepting a submission. Since this console was added,
 * `promoteSubmissionToReport` records the accepting editor as `promotedBy` on the entries it
 * writes. Older acceptances carry only the submitter's account in `modifiedBy`, so they are
 * left out of the accepted counts rather than credited to the submitter; for the same reason a
 * new incident created by an older acceptance counts for the submitter's account, and an older
 * link counts as the submitter's edit.
 */

const CREATION_WINDOW_MS = 2 * 60 * 1000;

type Collection = 'incidents' | 'reports';

interface Entry {
    collection: Collection;
    id: number;
    at: Date;
    by: string | null;
    promotedBy: string | null;
    kind: 'creation' | 'link' | 'edit';
}

const loadEntries = async (client: MongoClient, from: Date | null, to: Date | null): Promise<Entry[]> => {

    const collections = db(client);

    const projection = { _id: 1, incident_id: 1, report_number: 1, modifiedBy: 1, promotedBy: 1 };

    const [incidentEntries, reportEntries] = await Promise.all([
        collections.incidentsHistory.find(idRange(from, to), { projection }).toArray(),
        collections.reportsHistory.find(idRange(from, to), { projection }).toArray(),
    ]);

    const incidentIds = _.uniq(incidentEntries.map((entry) => entry.incident_id as number));

    const reportNumbers = _.uniq(reportEntries.map((entry) => entry.report_number as number));

    const [incidents, reports] = await Promise.all([
        collections.incidents.find({ incident_id: { $in: incidentIds } }, { projection: { _id: 0, incident_id: 1, created_at: 1 } }).toArray(),
        collections.reports.find({ report_number: { $in: reportNumbers } }, { projection: { _id: 1, report_number: 1, created_at: 1 } }).toArray(),
    ]);

    const createdAt = {
        incidents: new Map(incidents.map((incident) => [incident.incident_id as number, incident.created_at ? new Date(incident.created_at) : null])),
        reports: new Map(reports.map((report) => [report.report_number as number, report.created_at ? new Date(report.created_at) : savedAt(report)])),
    };

    const toEntry = (collection: Collection) => (entry: Record<string, any>): Entry => {

        const id = collection === 'incidents' ? entry.incident_id : entry.report_number;

        const at = savedAt(entry)!;

        const created = createdAt[collection].get(id);

        const nearCreation = !!created && Math.abs(at.getTime() - created.getTime()) < CREATION_WINDOW_MS;

        const promotedBy = entry.promotedBy || null;

        return {
            collection,
            id,
            at,
            by: entry.modifiedBy || null,
            promotedBy,
            kind: nearCreation || (promotedBy && collection === 'reports') ? 'creation' : promotedBy ? 'link' : 'edit',
        };
    }

    const entries = [...incidentEntries.map(toEntry('incidents')), ...reportEntries.map(toEntry('reports'))];

    // Only a record's first entry in the creation window is its creation.
    const seen = new Set<string>();

    for (const entry of _.sortBy(entries, (entry) => entry.at.getTime())) {

        const key = `${entry.collection}:${entry.id}`;

        if (entry.kind === 'creation' && seen.has(key) && !entry.promotedBy) entry.kind = 'edit';

        seen.add(key);
    }

    return entries;
}

/** The account credited with an entry: the accepting editor for an acceptance, otherwise the saver. */
const creditedTo = (entry: Entry) => {

    if (entry.kind === 'edit') return entry.by;

    if (entry.kind === 'link') return entry.promotedBy;

    return entry.promotedBy ?? (entry.collection === 'incidents' ? entry.by : null);
}

const titles = async (client: MongoClient, entries: { collection: Collection, id: number }[]) => {

    const collections = db(client);

    const incidentIds = _.uniq(entries.filter((e) => e.collection === 'incidents').map((e) => e.id));

    const reportNumbers = _.uniq(entries.filter((e) => e.collection === 'reports').map((e) => e.id));

    const [incidents, reports] = await Promise.all([
        collections.incidents.find({ incident_id: { $in: incidentIds } }, { projection: { _id: 0, incident_id: 1, title: 1 } }).toArray(),
        collections.reports.find({ report_number: { $in: reportNumbers } }, { projection: { _id: 0, report_number: 1, title: 1 } }).toArray(),
    ]);

    return {
        incidents: new Map(incidents.map((incident) => [incident.incident_id as number, incident.title as string])),
        reports: new Map(reports.map((report) => [report.report_number as number, report.title as string])),
    };
}

export const findEditorActivity = async (client: MongoClient, args: { from: Date, to: Date }) => {

    checkWindow(args.from, args.to);

    const [entries, rejections] = await Promise.all([
        loadEntries(client, args.from, args.to),
        db(client).submissions.find(
            { rejected_at: { $gte: args.from, $lt: args.to }, rejected_by: { $nin: [null, ''] } },
            { projection: { rejected_by: 1, rejected_at: 1 } }
        ).toArray(),
    ]);

    const stats = new Map<string, { incident_edits: number, report_edits: number, incidents_created: number, submissions_accepted: number, submissions_rejected: number, last_active: Date | null }>();

    const statsFor = (userId: string) => {

        if (!stats.has(userId)) stats.set(userId, { incident_edits: 0, report_edits: 0, incidents_created: 0, submissions_accepted: 0, submissions_rejected: 0, last_active: null });

        return stats.get(userId)!;
    }

    const touch = (row: { last_active: Date | null }, at: Date) => {

        if (!row.last_active || at > row.last_active) row.last_active = at;
    }

    for (const entry of entries) {

        const userId = creditedTo(entry);

        if (!userId) continue;

        const row = statsFor(userId);

        if (entry.kind === 'edit') {

            if (entry.collection === 'incidents') row.incident_edits++; else row.report_edits++;
        }
        else if (entry.kind === 'link') {

            // Part of an acceptance, which is counted with the report.
        }
        else if (entry.collection === 'incidents') {

            row.incidents_created++;
        }
        else if (entry.promotedBy) {

            row.submissions_accepted++;
        }

        touch(row, entry.at);
    }

    for (const rejection of rejections) {

        const row = statsFor(rejection.rejected_by);

        row.submissions_rejected++;

        touch(row, new Date(rejection.rejected_at));
    }

    const names = await getUserNames(client, [...stats.keys()]);

    return [...stats.entries()]
        .map(([userId, row]) => ({ userId, name: names.get(userId)?.name ?? null, roles: names.get(userId)?.roles ?? [], ...row }))
        .sort((a, b) => (b.incident_edits + b.report_edits + b.incidents_created + b.submissions_accepted + b.submissions_rejected) - (a.incident_edits + a.report_edits + a.incidents_created + a.submissions_accepted + a.submissions_rejected));
}

export const findEditorChanges = async (client: MongoClient, args: { userId: string, from: Date, to: Date, limit?: number | null }) => {

    checkWindow(args.from, args.to);

    const limit = Math.min(500, Math.max(1, args.limit ?? 100));

    const [entries, rejections] = await Promise.all([
        loadEntries(client, args.from, args.to),
        db(client).submissions.find(
            { rejected_at: { $gte: args.from, $lt: args.to }, rejected_by: args.userId },
            { projection: { _id: 1, title: 1, rejected_at: 1, rejection_reason: 1 } }
        ).toArray(),
    ]);

    const mine = entries.filter((entry) => entry.kind !== 'link' && creditedTo(entry) === args.userId);

    const names = await titles(client, mine);

    const changes = [
        ...mine.map((entry) => ({
            kind: entry.kind === 'creation' ? (entry.collection === 'incidents' ? 'created' : 'accepted') : 'edited',
            collection: entry.collection,
            incident_id: entry.collection === 'incidents' ? entry.id : null,
            report_number: entry.collection === 'reports' ? entry.id : null,
            submission_id: null,
            title: names[entry.collection].get(entry.id) ?? null,
            detail: null,
            at: entry.at,
        })),
        ...rejections.map((submission) => ({
            kind: 'rejected',
            collection: 'submissions',
            incident_id: null,
            report_number: null,
            submission_id: submission._id.toHexString(),
            title: submission.title ?? null,
            detail: submission.rejection_reason ?? null,
            at: new Date(submission.rejected_at),
        })),
    ];

    return _.sortBy(changes, (change) => -change.at.getTime()).slice(0, limit);
}

const INCIDENT_FIELDS = ['title', 'description', 'date', ...ENTITY_FIELDS, 'reports', 'editor_notes', 'editor_similar_incidents', 'editor_dissimilar_incidents'];

const REPORT_FIELDS = ['title', 'text', 'url', 'authors', 'date_published', 'language', 'image_url', 'tags', 'is_incident_report'];

/** For each field, how many times it went back to the value it had two versions before. */
export const backAndForth = (versions: Record<string, unknown>[], fields: string[]) => fields
    .map((field) => {

        const values = versions.map((version) => JSON.stringify(version[field] ?? null));

        let count = 0;

        for (let i = 2; i < values.length; i++) {

            if (values[i] === values[i - 2] && values[i] !== values[i - 1]) count++;
        }

        return { field, count };
    })
    .filter(({ count }) => count > 0);

export const findMostEditedRecords = async (client: MongoClient, args: { from: Date, to: Date, limit?: number | null }) => {

    checkWindow(args.from, args.to);

    const limit = Math.min(50, Math.max(1, args.limit ?? 20));

    const entries = (await loadEntries(client, args.from, args.to)).filter((entry) => entry.kind === 'edit');

    const groups = _.groupBy(entries, (entry) => `${entry.collection}:${entry.id}`);

    const top = _.sortBy(Object.values(groups), (group) => -group.length).slice(0, limit);

    const names = await titles(client, top.map((group) => group[0]));

    const users = await getUserNames(client, top.flatMap((group) => group.map((entry) => entry.by!)).filter(Boolean));

    const collections = db(client);

    const results = [];

    for (const group of top) {

        const { collection, id } = group[0];

        const fields = collection === 'incidents' ? INCIDENT_FIELDS : REPORT_FIELDS;

        const history = collection === 'incidents' ? collections.incidentsHistory : collections.reportsHistory;

        const filter = collection === 'incidents' ? { incident_id: id } : { report_number: id };

        const projection = Object.fromEntries(fields.map((field) => [field, 1]));

        // The versions saved in the period, plus the one before it to compare the first against.
        const [before, during] = await Promise.all([
            history.find({ ...filter, ...idRange(null, args.from) }, { projection }).sort({ _id: -1 }).limit(1).toArray(),
            history.find({ ...filter, ...idRange(args.from, args.to) }, { projection }).sort({ _id: 1 }).toArray(),
        ]);

        const versions = [...before, ...during];

        const editors = _.uniq(group.map((entry) => entry.by).filter(Boolean) as string[]);

        results.push({
            collection,
            incident_id: collection === 'incidents' ? id : null,
            report_number: collection === 'reports' ? id : null,
            title: names[collection].get(id) ?? null,
            edits: group.length,
            editors: editors.map((userId) => ({ userId, name: users.get(userId)?.name ?? null })),
            back_and_forth: backAndForth(versions, fields),
            last_edited: _.maxBy(group, (entry) => entry.at.getTime())!.at,
        });
    }

    return results;
}

export const findSiteChanges = async (client: MongoClient, args: { since: Date }) => {

    if (!(args.since instanceof Date) || isNaN(args.since.getTime())) throw new Error('since must be a valid date');

    const collections = db(client);

    const [entries, entities] = await Promise.all([
        loadEntries(client, args.since, null),
        collections.entities.find(
            { $or: [{ date_modified: { $gte: args.since } }, { created_at: { $gte: args.since } }] },
            { projection: { _id: 0, entity_id: 1, name: 1, created_at: 1 } }
        ).toArray(),
    ]);

    const names = await titles(client, entries);

    const users = await getUserNames(client, entries.map((entry) => creditedTo(entry)!).filter(Boolean));

    const summarize = (collection: Collection) => Object.values(_.groupBy(entries.filter((entry) => entry.collection === collection), (entry) => entry.id))
        .map((group) => ({
            id: group[0].id,
            title: names[collection].get(group[0].id) ?? null,
            saves: group.length,
            created: group.some((entry) => entry.kind === 'creation'),
            editors: _.uniq(group.map(creditedTo).filter(Boolean) as string[]).map((userId) => ({ userId, name: users.get(userId)?.name ?? null })),
            last_saved: _.maxBy(group, (entry) => entry.at.getTime())!.at,
        }))
        .sort((a, b) => b.last_saved.getTime() - a.last_saved.getTime());

    const incidents = summarize('incidents');

    const reports = summarize('reports');

    // A report's change shows on the pages of the incidents it belongs to.
    const parents = await collections.incidents.find(
        { reports: { $in: reports.map((report) => report.id) } },
        { projection: { _id: 0, incident_id: 1, reports: 1 } }
    ).toArray();

    const parentsOf = (number: number) => parents.filter((incident) => (incident.reports || []).includes(number)).map((incident) => incident.incident_id as number);

    const pages = _.uniq([
        ...incidents.map((incident) => `/cite/${incident.id}/`),
        ...reports.flatMap((report) => [`/reports/${report.id}/`, ...parentsOf(report.id).map((id) => `/cite/${id}/`)]),
        ...entities.map((entity) => `/entities/${entity.entity_id}/`),
    ]).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    return {
        since: args.since,
        incidents: incidents.map(({ id, ...rest }) => ({ incident_id: id, ...rest })),
        reports: reports.map(({ id, ...rest }) => ({ report_number: id, incident_ids: parentsOf(id), ...rest })),
        entities: entities.map((entity) => ({ entity_id: entity.entity_id, name: entity.name, created: !!entity.created_at && new Date(entity.created_at) >= args.since })),
        pages,
    };
}
