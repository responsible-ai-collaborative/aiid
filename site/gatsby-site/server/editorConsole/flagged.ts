import { Context, DBReport } from "../interfaces";
import { logIncidentHistory, logReportHistory } from "../fields/common";
import { db, getDuplicateIncidentIds } from "./common";

/**
 * Content readers flagged, for the editor console:
 *
 * - reports flagged with the Flag button on a report (`flag: true`, SEE: flagReport in
 *   server/fields/reports.ts), and
 * - similar incidents flagged as not similar on an incident page (`flagged_dissimilar_incidents`,
 *   SEE: flagIncidentSimilarity in server/fields/incidents.ts).
 *
 * Resolving a flag saves the changed report or incident with its history, like any other edit.
 */

const isoDate = (value: unknown) => {

    if (!value) return null;

    const date = value instanceof Date ? value : new Date(value as string);

    return isNaN(date.getTime()) ? null : date.toISOString();
}

export const findFlaggedContent = async (context: Context) => {

    const collections = db(context.client);

    const [reports, flaggedIncidents, retired] = await Promise.all([
        collections.reports.find(
            { flag: true },
            { projection: { _id: 0, report_number: 1, title: 1, url: 1, source_domain: 1, date_modified: 1 } }
        ).toArray(),
        collections.incidents.find(
            { 'flagged_dissimilar_incidents.0': { $exists: true } },
            { projection: { _id: 0, incident_id: 1, title: 1, flagged_dissimilar_incidents: 1 } }
        ).toArray(),
        getDuplicateIncidentIds(context.client),
    ]);

    const reportNumbers = reports.map((report) => report.report_number as number);

    const flaggedIds = [...new Set(flaggedIncidents.flatMap((incident) => (incident.flagged_dissimilar_incidents || []) as number[]))];

    const [parents, others] = await Promise.all([
        collections.incidents.find({ reports: { $in: reportNumbers } }, { projection: { _id: 0, incident_id: 1, reports: 1 } }).toArray(),
        collections.incidents.find({ incident_id: { $in: flaggedIds } }, { projection: { _id: 0, incident_id: 1, title: 1 } }).toArray(),
    ]);

    const titles = new Map(others.map((incident) => [incident.incident_id as number, incident.title as string]));

    return {
        reports: reports
            .map((report) => ({
                report_number: report.report_number as number,
                title: (report.title as string) ?? null,
                url: (report.url as string) ?? null,
                source_domain: (report.source_domain as string) ?? null,
                date_modified: isoDate(report.date_modified),
                incident_ids: parents
                    .filter((incident) => ((incident.reports || []) as number[]).includes(report.report_number as number))
                    .map((incident) => incident.incident_id as number)
                    .sort((a, b) => a - b),
            }))
            .sort((a, b) => b.report_number - a.report_number),
        similarity: flaggedIncidents
            .filter((incident) => !retired.has(incident.incident_id))
            .flatMap((incident) => [...new Set((incident.flagged_dissimilar_incidents || []) as number[])].map((other) => ({
                incident_id: incident.incident_id as number,
                title: incident.title ?? null,
                other_incident_id: other,
                other_title: titles.get(other) ?? null,
            })))
            .sort((a, b) => b.incident_id - a.incident_id || a.other_incident_id - b.other_incident_id),
    };
}

/** Clears a report's flag. */
export const clearReportFlag = async (context: Context, args: { report_number: number }) => {

    const reports = db(context.client).reports;

    const report = await reports.findOne({ report_number: args.report_number }, { projection: { flag: 1 } });

    if (!report) throw new Error(`Report ${args.report_number} not found`);

    if (!report.flag) return { ok: true, message: 'not_flagged' };

    const now = new Date();

    // The history pages order versions by `date_modified`.
    await reports.updateOne(
        { report_number: args.report_number },
        { $set: { flag: false, date_modified: now, epoch_date_modified: Math.floor(now.getTime() / 1000) } }
    );

    const updated = await reports.findOne({ report_number: args.report_number });

    if (updated) await logReportHistory(updated as unknown as DBReport, context);

    return { ok: true, message: null };
}

/**
 * Resolves a reader's flag that `other_incident_id` is not similar to `incident_id`. With
 * `dissimilar`, the editor agrees: the other incident is recorded as dissimilar, which takes it
 * off the incident's similar incidents. Without it, the flag is dropped and the list stays as it
 * was.
 */
export const resolveSimilarityFlag = async (context: Context, args: { incident_id: number, other_incident_id: number, dissimilar: boolean }) => {

    const incidents = db(context.client).incidents;

    const incident = await incidents.findOne({ incident_id: args.incident_id }, { projection: { flagged_dissimilar_incidents: 1 } });

    if (!incident) throw new Error(`Incident ${args.incident_id} not found`);

    if (!((incident.flagged_dissimilar_incidents || []) as number[]).includes(args.other_incident_id)) {

        return { ok: true, message: 'not_flagged', incident_id: args.incident_id };
    }

    const update: Record<string, any> = {
        $pull: args.dissimilar
            ? { flagged_dissimilar_incidents: args.other_incident_id, editor_similar_incidents: args.other_incident_id }
            : { flagged_dissimilar_incidents: args.other_incident_id },
        $set: { date_modified: new Date() },
    };

    if (args.dissimilar) {

        update.$addToSet = { editor_dissimilar_incidents: args.other_incident_id };
    }

    await incidents.updateOne({ incident_id: args.incident_id }, update);

    const updated = await incidents.findOne({ incident_id: args.incident_id });

    if (updated) await logIncidentHistory(updated, context);

    return { ok: true, message: null, incident_id: args.incident_id };
}
