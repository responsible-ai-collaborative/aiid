import { ObjectId } from "mongodb";
import { Context, DBIncident, DBReport } from "../interfaces";
import { incidentEmbedding, linkReportsToIncidents, logIncidentHistory, logReportHistory, toUnixTime } from "../fields/common";
import { db, ENTITY_FIELDS } from "./common";

/**
 * Data integrity checks for the editor console, and their repairs.
 *
 * Every check computes its full list of problems from the current data. A repair runs the
 * check again and acts only on what it still finds, so a stale page in the browser cannot
 * apply a fix that no longer applies.
 *
 * Not checked, because they are allowed:
 * - A report listed in several incidents (one report can underlie several incidents).
 * - A report linked to no incident with `is_incident_report: false` (an issue report; unlinking
 *   a report makes it one).
 * - A duplicate incident that still exists (it stays in the database and its page redirects;
 *   SEE: page-creators/createDuplicatePages.js).
 */

export const CHECKS = [
    'orphaned_report',
    'missing_report',
    'missing_entity',
    'missing_classification_target',
    'unmerged_duplicate',
    'epoch_mismatch',
    'orphaned_translation',
    'missing_similar_incident',
] as const;

export type Check = typeof CHECKS[number];

/** Checks whose only repair is unambiguous, so "repair all" is offered. */
const REPAIR_ALL: Check[] = ['missing_report', 'missing_classification_target', 'epoch_mismatch', 'orphaned_translation', 'missing_similar_incident'];

const MAX_ITEMS = 200;

/** Further apart than a day counts as a mismatch, so epochs computed in a local time zone don't. */
const EPOCH_TOLERANCE = 24 * 60 * 60;

const SIMILARITY_FIELDS = ['editor_similar_incidents', 'editor_dissimilar_incidents', 'flagged_dissimilar_incidents'] as const;

export interface IntegrityItem {
    key: string;
    detail?: string;
    incident_id?: number;
    incident_ids?: number[];
    report_number?: number;
    report_numbers?: number[];
    entity_id?: string;
    suggested_incident_id?: number;
    actions: string[];
}

const loadData = async (context: Context) => {

    const collections = db(context.client);

    const [incidents, reports, entityIds, classifications, duplicates, incidentTranslationIds, reportTranslationNumbers] = await Promise.all([
        collections.incidents.find({}, {
            projection: {
                _id: 0, incident_id: 1, title: 1, reports: 1, nlp_similar_incidents: 1,
                ...Object.fromEntries(ENTITY_FIELDS.map((field) => [field, 1])),
                ...Object.fromEntries(SIMILARITY_FIELDS.map((field) => [field, 1])),
            },
        }).toArray(),
        collections.reports.find({}, {
            projection: { _id: 0, report_number: 1, title: 1, is_incident_report: 1, date_published: 1, date_submitted: 1, epoch_date_published: 1, epoch_date_submitted: 1 },
        }).toArray(),
        collections.entities.distinct('entity_id'),
        collections.classifications.find({}, { projection: { _id: 1, namespace: 1, incidents: 1, reports: 1 } }).toArray(),
        collections.duplicates.find({}).toArray(),
        collections.incidentTranslations.distinct('incident_id'),
        collections.reportTranslations.distinct('report_number'),
    ]);

    return {
        incidents: incidents as unknown as (DBIncident & { nlp_similar_incidents?: { incident_id?: number }[] })[],
        reports,
        entityIds: new Set(entityIds as string[]),
        classifications,
        duplicates,
        incidentIds: new Set(incidents.map((incident) => incident.incident_id as number)),
        reportNumbers: new Set(reports.map((report) => report.report_number as number)),
        incidentTranslationIds: incidentTranslationIds as number[],
        reportTranslationNumbers: reportTranslationNumbers as number[],
    };
}

type Data = Awaited<ReturnType<typeof loadData>>;

const orphanedReports = async (data: Data, context: Context): Promise<IntegrityItem[]> => {

    const linked = new Set(data.incidents.flatMap((incident) => incident.reports || []));

    const orphans = data.reports.filter((report) => report.is_incident_report !== false && !linked.has(report.report_number));

    if (!orphans.length) return [];

    // The incident each report was last seen in, from the incident history snapshots.
    const numbers = orphans.map((report) => report.report_number as number);

    const snapshots = await db(context.client).incidentsHistory
        .find({ reports: { $in: numbers } }, { projection: { _id: 1, incident_id: 1, reports: 1 } })
        .sort({ _id: -1 })
        .toArray();

    const duplicateIds = new Set(data.duplicates.map((duplicate) => duplicate.duplicate_incident_number as number));

    const lastSeenIn = new Map<number, number>();

    for (const snapshot of snapshots) {

        for (const number of (snapshot.reports || []) as number[]) {

            if (numbers.includes(number) && !lastSeenIn.has(number) && data.incidentIds.has(snapshot.incident_id) && !duplicateIds.has(snapshot.incident_id)) {

                lastSeenIn.set(number, snapshot.incident_id);
            }
        }
    }

    return orphans.map((report) => {

        const suggested = lastSeenIn.get(report.report_number);

        return {
            key: String(report.report_number),
            report_number: report.report_number,
            detail: report.title,
            suggested_incident_id: suggested,
            actions: suggested ? ['relink', 'issue_report'] : ['issue_report'],
        };
    });
}

const missingReports = (data: Data): IntegrityItem[] => data.incidents
    .map((incident) => ({ incident, missing: (incident.reports || []).filter((number) => !data.reportNumbers.has(number)) }))
    .filter(({ missing }) => missing.length > 0)
    .map(({ incident, missing }) => ({
        key: String(incident.incident_id),
        incident_id: incident.incident_id!,
        report_numbers: missing,
        detail: incident.title ?? undefined,
        actions: ['remove'],
    }));

const missingEntities = (data: Data): IntegrityItem[] => {

    const byEntity = new Map<string, { incident_ids: Set<number>, fields: Set<string> }>();

    for (const incident of data.incidents) {

        for (const field of ENTITY_FIELDS) {

            for (const entityId of (incident[field] || []) as string[]) {

                if (!data.entityIds.has(entityId)) {

                    const entry = byEntity.get(entityId) || { incident_ids: new Set<number>(), fields: new Set<string>() };

                    entry.incident_ids.add(incident.incident_id!);

                    entry.fields.add(field);

                    byEntity.set(entityId, entry);
                }
            }
        }
    }

    return [...byEntity.entries()].map(([entity_id, { incident_ids, fields }]) => ({
        key: entity_id,
        entity_id,
        incident_ids: [...incident_ids].sort((a, b) => a - b),
        detail: [...fields].join(', '),
        actions: ['create', 'remove'],
    }));
}

const missingClassificationTargets = (data: Data): IntegrityItem[] => data.classifications
    .map((classification) => ({
        classification,
        incidents: ((classification.incidents || []) as number[]).filter((id) => !data.incidentIds.has(id)),
        reports: ((classification.reports || []) as number[]).filter((number) => !data.reportNumbers.has(number)),
    }))
    .filter(({ incidents, reports }) => incidents.length || reports.length)
    .map(({ classification, incidents, reports }) => ({
        key: (classification._id as ObjectId).toHexString(),
        incident_ids: incidents,
        report_numbers: reports,
        detail: classification.namespace as string,
        actions: ['remove'],
    }));

const unmergedDuplicates = (data: Data): IntegrityItem[] => {

    const trueOf = new Map(data.duplicates.map((duplicate) => [duplicate.duplicate_incident_number as number, duplicate.true_incident_number as number]));

    const incidentsById = new Map(data.incidents.map((incident) => [incident.incident_id!, incident]));

    const finalTarget = (id: number) => {

        const seen = new Set<number>();

        while (trueOf.has(id) && !seen.has(id)) {

            seen.add(id);

            id = trueOf.get(id)!;
        }

        return seen.has(id) ? null : id;
    }

    const items: IntegrityItem[] = [];

    for (const duplicate of data.duplicates) {

        const duplicateId = duplicate.duplicate_incident_number as number;

        const trueId = duplicate.true_incident_number as number;

        const base = { key: String(duplicateId), incident_id: duplicateId, suggested_incident_id: trueId };

        if (!incidentsById.has(trueId)) {

            items.push({ ...base, detail: 'target_missing', actions: [] });

            continue;
        }

        if (trueOf.has(trueId)) {

            const final = finalTarget(trueId);

            items.push(final === null || final === duplicateId
                ? { ...base, detail: 'cycle', actions: [] }
                : { ...base, suggested_incident_id: final, detail: 'chain', actions: ['retarget'] });

            continue;
        }

        const target = incidentsById.get(trueId)!;

        const missing = (incidentsById.get(duplicateId)?.reports || []).filter((number) => !(target.reports || []).includes(number));

        if (missing.length) {

            items.push({ ...base, report_numbers: missing, detail: 'reports_not_moved', actions: ['link'] });
        }
    }

    return items;
}

const epochIssues = (report: Record<string, any>) => {

    const issues: { field: string, epoch: number | null }[] = [];

    for (const [epochField, dateField] of [['epoch_date_published', 'date_published'], ['epoch_date_submitted', 'date_submitted']]) {

        const time = new Date(report[dateField]).getTime();

        const expected = Number.isFinite(time) ? Math.floor(time / 1000) : null;

        const stored = report[epochField];

        const valid = typeof stored === 'number' && Number.isFinite(stored);

        if (!valid || (expected !== null && Math.abs(stored - expected) > EPOCH_TOLERANCE)) {

            issues.push({ field: epochField, epoch: expected });
        }
    }

    return issues;
}

const epochMismatches = (data: Data): IntegrityItem[] => data.reports
    .map((report) => ({ report, issues: epochIssues(report) }))
    .filter(({ issues }) => issues.length)
    .map(({ report, issues }) => ({
        key: String(report.report_number),
        report_number: report.report_number,
        detail: issues.map(({ field, epoch }) => epoch === null ? `${field} (date invalid)` : field).join(', '),
        actions: issues.every(({ epoch }) => epoch !== null) ? ['recompute'] : [],
    }));

const orphanedTranslations = (data: Data): IntegrityItem[] => [
    ...data.incidentTranslationIds
        .filter((id) => !data.incidentIds.has(id))
        .map((id) => ({ key: `incidents:${id}`, incident_id: id, actions: ['delete'] })),
    ...data.reportTranslationNumbers
        .filter((number) => !data.reportNumbers.has(number))
        .map((number) => ({ key: `reports:${number}`, report_number: number, actions: ['delete'] })),
];

const missingSimilarIncidents = (data: Data): IntegrityItem[] => data.incidents
    .map((incident) => {

        const missing = new Set<number>();

        for (const field of SIMILARITY_FIELDS) {

            for (const id of ((incident as any)[field] || []) as number[]) {

                if (!data.incidentIds.has(id)) missing.add(id);
            }
        }

        for (const similar of incident.nlp_similar_incidents || []) {

            if (similar?.incident_id != null && !data.incidentIds.has(similar.incident_id)) missing.add(similar.incident_id);
        }

        return { incident, missing: [...missing] };
    })
    .filter(({ missing }) => missing.length)
    .map(({ incident, missing }) => ({
        key: String(incident.incident_id),
        incident_id: incident.incident_id!,
        incident_ids: missing,
        detail: incident.title ?? undefined,
        actions: ['remove'],
    }));

const detect = async (check: Check, data: Data, context: Context): Promise<IntegrityItem[]> => {

    switch (check) {
        case 'orphaned_report': return orphanedReports(data, context);
        case 'missing_report': return missingReports(data);
        case 'missing_entity': return missingEntities(data);
        case 'missing_classification_target': return missingClassificationTargets(data);
        case 'unmerged_duplicate': return unmergedDuplicates(data);
        case 'epoch_mismatch': return epochMismatches(data);
        case 'orphaned_translation': return orphanedTranslations(data);
        case 'missing_similar_incident': return missingSimilarIncidents(data);
    }
}

export const findIntegrityIssues = async (context: Context) => {

    const data = await loadData(context);

    const results = [];

    for (const check of CHECKS) {

        const items = await detect(check, data, context);

        results.push({ check, count: items.length, repair_all: REPAIR_ALL.includes(check), items: items.slice(0, MAX_ITEMS) });
    }

    return results;
}

const updateIncident = async (context: Context, incident_id: number, update: Record<string, unknown>) => {

    const incidents = db(context.client).incidents;

    // The history pages order versions by `date_modified`.
    await incidents.updateOne({ incident_id }, { ...update, $set: { ...((update.$set as object) || {}), date_modified: new Date() } });

    const updated = await incidents.findOne({ incident_id });

    if (updated) await logIncidentHistory(updated, context);
}

const recomputeEmbedding = async (context: Context, incident_id: number) => {

    const collections = db(context.client);

    const incident = await collections.incidents.findOne({ incident_id });

    const reports = await collections.reports.find({ report_number: { $in: incident?.reports || [] } }).toArray();

    const embedding = incidentEmbedding(reports);

    await collections.incidents.updateOne({ incident_id }, embedding ? { $set: { embedding } } : { $unset: { embedding: '' } });
}

const modified = () => {

    const now = new Date();

    return { date_modified: now, epoch_date_modified: Math.floor(now.getTime() / 1000) };
}

const entityName = (entityId: string) => entityId
    .split('-')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');

const repairItem = async (check: Check, item: IntegrityItem, action: string, context: Context) => {

    const collections = db(context.client);

    switch (`${check}:${action}`) {

        case 'orphaned_report:relink': {

            await linkReportsToIncidents(context.client, [item.report_number!], [item.suggested_incident_id!]);

            await updateIncident(context, item.suggested_incident_id!, {});

            return;
        }

        case 'orphaned_report:issue_report': {

            await collections.reports.updateOne({ report_number: item.report_number! }, { $set: { is_incident_report: false, ...modified() } });

            const updated = await collections.reports.findOne({ report_number: item.report_number! });

            if (updated) await logReportHistory(updated as unknown as DBReport, context);

            return;
        }

        case 'missing_report:remove': {

            // @ts-ignore $pull with $in on a number array
            await updateIncident(context, item.incident_id!, { $pull: { reports: { $in: item.report_numbers! } } });

            await recomputeEmbedding(context, item.incident_id!);

            return;
        }

        case 'missing_entity:create': {

            const now = new Date();

            await collections.entities.updateOne(
                { entity_id: item.entity_id! },
                { $setOnInsert: { entity_id: item.entity_id!, name: entityName(item.entity_id!), created_at: now, date_modified: now } },
                { upsert: true }
            );

            return;
        }

        case 'missing_entity:remove': {

            for (const incident_id of item.incident_ids || []) {

                await updateIncident(context, incident_id, { $pull: Object.fromEntries(ENTITY_FIELDS.map((field) => [field, item.entity_id!])) });
            }

            return;
        }

        case 'missing_classification_target:remove': {

            await collections.classifications.updateOne(
                { _id: new ObjectId(item.key) },
                { $pull: { incidents: { $in: item.incident_ids || [] }, reports: { $in: item.report_numbers || [] } } } as any
            );

            return;
        }

        case 'unmerged_duplicate:retarget': {

            await collections.duplicates.updateOne(
                { duplicate_incident_number: item.incident_id! },
                { $set: { true_incident_number: item.suggested_incident_id! } }
            );

            return;
        }

        case 'unmerged_duplicate:link': {

            await updateIncident(context, item.suggested_incident_id!, { $addToSet: { reports: { $each: item.report_numbers! } } });

            await recomputeEmbedding(context, item.suggested_incident_id!);

            return;
        }

        case 'epoch_mismatch:recompute': {

            const report = await collections.reports.findOne({ report_number: item.report_number! });

            if (!report) return;

            const $set = Object.fromEntries(epochIssues(report).map(({ field }) => [
                field,
                toUnixTime(report[field === 'epoch_date_published' ? 'date_published' : 'date_submitted'], field),
            ]));

            await collections.reports.updateOne({ report_number: item.report_number! }, { $set: { ...$set, ...modified() } });

            const updated = await collections.reports.findOne({ report_number: item.report_number! });

            if (updated) await logReportHistory(updated as unknown as DBReport, context);

            return;
        }

        case 'orphaned_translation:delete': {

            if (item.incident_id != null) {

                await collections.incidentTranslations.deleteMany({ incident_id: item.incident_id });
            }
            else {

                await collections.reportTranslations.deleteMany({ report_number: item.report_number! });
            }

            return;
        }

        case 'missing_similar_incident:remove': {

            const missing = item.incident_ids || [];

            await updateIncident(context, item.incident_id!, {
                $pull: {
                    ...Object.fromEntries(SIMILARITY_FIELDS.map((field) => [field, { $in: missing }])),
                    nlp_similar_incidents: { incident_id: { $in: missing } },
                },
            });

            return;
        }

        default:
            throw new Error(`${action} is not a repair for ${check}`);
    }
}

/**
 * Repairs one problem (`key`), or every problem of a check whose repair is unambiguous
 * (`key: "*"`), with the given action (default: the problem's first action).
 */
export const repairIntegrityIssue = async (context: Context, args: { check: string, key: string, action?: string | null }) => {

    const check = args.check as Check;

    if (!CHECKS.includes(check)) {

        throw new Error(`Unknown check: ${args.check}`);
    }

    if (args.key === '*' && !REPAIR_ALL.includes(check)) {

        throw new Error(`${check} problems must be repaired one at a time`);
    }

    const items = await detect(check, await loadData(context), context);

    const targets = args.key === '*' ? items : items.filter((item) => item.key === args.key);

    if (!targets.length) {

        return { ok: true, repaired: 0, message: 'Nothing to repair: the problem is no longer there' };
    }

    let repaired = 0;

    for (const item of targets) {

        const action = args.action || item.actions[0];

        if (!action || !item.actions.includes(action)) {

            if (args.key === '*') continue;

            throw new Error(`${args.action || 'This problem'} cannot be repaired automatically`);
        }

        await repairItem(check, item, action, context);

        repaired++;
    }

    return { ok: true, repaired, message: null };
}
