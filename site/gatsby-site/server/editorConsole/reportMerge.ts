import _ from "lodash";
import { Context, DBReport } from "../interfaces";
import { logReportHistory } from "../fields/common";
import { db } from "./common";
import { recomputeIncidentEmbedding, saveIncident } from "./incidentSave";
import { fillMissingIncidentImages } from "../incidentImage";

/**
 * Merging two duplicate reports, for the editor console's possible duplicates.
 *
 * The editor compares the two reports field by field and picks which report's value to keep for
 * each, and which report number survives. The kept report takes the chosen values and takes the
 * other report's place in every incident and classification, and the other report is deleted.
 *
 * A merge is recorded in `history.incident_operations` (type `report_merge`, beside incident
 * merges and splits) with both reports as they were, so it can be undone while the kept report
 * and the incidents it touched are unchanged. SEE: server/editorConsole/mergeSplit.ts
 */

/** The fields an editor chooses between, each with the stored fields that go with it. */
export const REPORT_MERGE_FIELDS: Record<string, string[]> = {
    title: ['title'],
    url: ['url', 'source_domain'],
    authors: ['authors'],
    submitters: ['submitters', 'user'],
    date_published: ['date_published', 'epoch_date_published'],
    date_submitted: ['date_submitted', 'epoch_date_submitted'],
    date_downloaded: ['date_downloaded', 'epoch_date_downloaded'],
    language: ['language'],
    description: ['description'],
    text: ['text', 'plain_text', 'embedding', 'snippet_max_characters'],
    image_url: ['image_url', 'cloudinary_id'],
    tags: ['tags'],
    is_incident_report: ['is_incident_report'],
    inputs_outputs: ['inputs_outputs'],
    editor_notes: ['editor_notes'],
};

const DATE_FIELDS = ['date_published', 'date_submitted', 'date_downloaded'];

type Doc = Record<string, any>;

/** A field's value as text, for comparing the two reports side by side. */
const displayValue = (field: string, report: Doc): string | null => {

    const value = report[field];

    if (value === undefined || value === null || value === '') return null;

    if (DATE_FIELDS.includes(field)) {

        const date = value instanceof Date ? value : new Date(value);

        return isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10);
    }

    if (Array.isArray(value)) return value.length ? value.join(', ') : null;

    return String(value);
}

const sameNumbers = (a: number[] = [], b: number[] = []) => _.isEqual([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y));

/** An incident's reports once `discard` is merged into `keep`, in the same order. */
const replaceReport = (reports: number[], keep: number, discard: number) => {

    if (!reports.includes(discard)) return reports;

    return reports.includes(keep)
        ? reports.filter((number) => number !== discard)
        : reports.map((number) => (number === discard ? keep : number));
}

const load = async (context: Context, numbers: number[]) => {

    const collections = db(context.client);

    const [reports, incidents, classifications] = await Promise.all([
        collections.reports.find({ report_number: { $in: numbers } }).toArray(),
        collections.incidents.find({ reports: { $in: numbers } }, { projection: { _id: 0, incident_id: 1, reports: 1 } }).toArray(),
        collections.classifications.find({ reports: { $in: numbers } }, { projection: { _id: 1, namespace: 1, reports: 1 } }).toArray(),
    ]);

    return { reports, incidents, classifications };
}

export const previewReportMerge = async (context: Context, args: { report_number: number, other_report_number: number }) => {

    const numbers = [args.report_number, args.other_report_number];

    const { reports, incidents, classifications } = await load(context, numbers);

    const translations = await db(context.client).reportTranslations
        .find({ report_number: { $in: numbers } }, { projection: { _id: 0, report_number: 1, language: 1 } })
        .toArray();

    const problems: string[] = [];

    if (args.report_number === args.other_report_number) problems.push('same_report');

    const namespacesOf = (number: number) => classifications
        .filter((classification) => ((classification.reports || []) as number[]).includes(number))
        .map((classification) => classification.namespace as string);

    // Two classifications in one namespace can't be combined automatically.
    const conflicts = _.intersection(namespacesOf(args.report_number), namespacesOf(args.other_report_number));

    if (conflicts.length && args.report_number !== args.other_report_number) problems.push('classification_conflict');

    const side = (number: number) => {

        const report = reports.find((r) => r.report_number === number);

        if (!report) {

            problems.push('report_missing');

            return null;
        }

        return {
            report_number: number,
            title: report.title ?? null,
            text_length: typeof report.text === 'string' ? report.text.length : 0,
            incident_ids: incidents
                .filter((incident) => ((incident.reports || []) as number[]).includes(number))
                .map((incident) => incident.incident_id as number)
                .sort((a, b) => a - b),
            classifications: namespacesOf(number),
            translations: translations.filter((t) => t.report_number === number).map((t) => t.language as string).sort(),
            fields: Object.keys(REPORT_MERGE_FIELDS).map((field) => ({ field, value: displayValue(field, report) })),
        };
    }

    const a = side(args.report_number);

    const b = side(args.other_report_number);

    return { a, b, conflicts, problems: [...new Set(problems)] };
}

export const mergeReports = async (context: Context, args: { keep_report_number: number, discard_report_number: number, take_from_discarded: string[] }) => {

    const unknown = args.take_from_discarded.filter((field) => !REPORT_MERGE_FIELDS[field]);

    if (unknown.length) throw new Error(`Unknown fields: ${unknown.join(', ')}`);

    const keepNumber = args.keep_report_number;

    const discardNumber = args.discard_report_number;

    const preview = await previewReportMerge(context, { report_number: keepNumber, other_report_number: discardNumber });

    if (preview.problems.length) throw new Error(`Cannot merge: ${preview.problems.join(', ')}`);

    const collections = db(context.client);

    const { reports, incidents, classifications } = await load(context, [keepNumber, discardNumber]);

    const keep = reports.find((report) => report.report_number === keepNumber)! as Doc;

    const discard = reports.find((report) => report.report_number === discardNumber)! as Doc;

    const take = [...new Set(args.take_from_discarded)];

    const now = new Date();

    const $set: Doc = { date_modified: now, epoch_date_modified: Math.floor(now.getTime() / 1000) };

    const $unset: Doc = {};

    for (const field of take) {

        for (const stored of REPORT_MERGE_FIELDS[field]) {

            if (discard[stored] === undefined) $unset[stored] = '';

            else $set[stored] = discard[stored];
        }
    }

    const incidentsAfter = incidents.map((incident) => ({
        incident_id: incident.incident_id as number,
        reports: replaceReport((incident.reports || []) as number[], keepNumber, discardNumber),
    }));

    const movedClassifications = classifications.filter((classification) => ((classification.reports || []) as number[]).includes(discardNumber));

    const [keepTranslations, discardTranslations] = await Promise.all([
        collections.reportTranslations.find({ report_number: keepNumber }).toArray(),
        collections.reportTranslations.find({ report_number: discardNumber }).toArray(),
    ]);

    const takesTitle = take.includes('title');

    const takesText = take.includes('text');

    const operation = {
        type: 'report_merge',
        status: 'started',
        report_number: keepNumber,
        other_report_number: discardNumber,
        incident_ids: incidentsAfter.map((incident) => incident.incident_id).sort((a, b) => a - b),
        report_numbers: [discardNumber],
        fields: take,
        created_by: context.user?.id ?? null,
        created_at: now,
        before: {
            report: keep,
            discarded: discard,
            incidents: incidents.map((incident) => ({ incident_id: incident.incident_id, reports: incident.reports || [] })),
            classifications: movedClassifications.map((classification) => ({ _id: classification._id, reports: classification.reports })),
            translations: [...keepTranslations, ...discardTranslations],
        },
        after: { date_modified: now, incidents: incidentsAfter },
    };

    const { insertedId } = await collections.incidentOperations.insertOne(operation);

    await collections.reports.updateOne({ report_number: keepNumber }, Object.keys($unset).length ? { $set, $unset } : { $set });

    const updated = await collections.reports.findOne({ report_number: keepNumber });

    await logReportHistory(updated as unknown as DBReport, context);

    for (const incident of incidentsAfter) {

        const before = (incidents.find((i) => i.incident_id === incident.incident_id)?.reports || []) as number[];

        if (!_.isEqual(before, incident.reports)) {

            await saveIncident(context, incident.incident_id, { reports: incident.reports });
        }
        else if (takesText) {

            // The kept report's text, and so its embedding, may have changed.
            await recomputeIncidentEmbedding(context, incident.incident_id);
        }
    }

    for (const classification of movedClassifications) {

        await collections.classifications.updateOne(
            { _id: classification._id },
            { $set: { reports: _.union(((classification.reports || []) as number[]).filter((number) => number !== discardNumber), [keepNumber]) } }
        );
    }

    if (takesTitle && takesText) {

        // The kept report now reads as the other one did, and so do its translations.
        await collections.reportTranslations.deleteMany({ report_number: keepNumber });

        await collections.reportTranslations.updateMany({ report_number: discardNumber }, { $set: { report_number: keepNumber } });
    }
    else {

        if (takesTitle || takesText) {

            // Left for the translation job to redo. SEE: src/scripts/reportTranslator.js
            await collections.reportTranslations.updateMany({ report_number: keepNumber }, { $set: { dirty: true } });
        }

        await collections.reportTranslations.deleteMany({ report_number: discardNumber });
    }

    await collections.reports.deleteOne({ report_number: discardNumber });

    // The kept report may bring an image to incidents that had none.
    await fillMissingIncidentImages(context.client, { incident_id: { $in: operation.incident_ids } });

    await collections.incidentOperations.updateOne({ _id: insertedId }, { $set: { status: 'done' } });

    return { ok: true, message: null, operation_id: insertedId.toHexString(), count: incidentsAfter.length };
}

/** Why a report merge can't be undone any more, or null when it can. */
export const reportMergeUndoBlocker = async (context: Context, operation: Doc) => {

    const collections = db(context.client);

    const [kept, recreated, incidents] = await Promise.all([
        collections.reports.findOne({ report_number: operation.report_number }, { projection: { date_modified: 1 } }),
        collections.reports.findOne({ report_number: operation.other_report_number }, { projection: { _id: 1 } }),
        collections.incidents.find({ incident_id: { $in: operation.incident_ids || [] } }, { projection: { _id: 0, incident_id: 1, reports: 1 } }).toArray(),
    ]);

    if (!kept || recreated) return 'changed_since';

    if (new Date(kept.date_modified).getTime() !== new Date(operation.after.date_modified).getTime()) return 'changed_since';

    for (const after of operation.after.incidents as { incident_id: number, reports: number[] }[]) {

        const current = incidents.find((incident) => incident.incident_id === after.incident_id);

        if (!current || !sameNumbers(current.reports || [], after.reports)) return 'changed_since';
    }

    return null;
}

export const undoReportMerge = async (context: Context, operation: Doc) => {

    const collections = db(context.client);

    const now = new Date();

    // Restored with a new modification date, so the history pages list the undo last.
    const restored = { ...operation.before.report, date_modified: now, epoch_date_modified: Math.floor(now.getTime() / 1000) };

    await collections.reports.replaceOne({ report_number: operation.report_number }, restored);

    await logReportHistory(restored as DBReport, context);

    await collections.reports.insertOne(operation.before.discarded);

    for (const before of operation.before.incidents as { incident_id: number, reports: number[] }[]) {

        const after = (operation.after.incidents as { incident_id: number, reports: number[] }[]).find((incident) => incident.incident_id === before.incident_id);

        if (!_.isEqual(before.reports, after?.reports)) {

            await saveIncident(context, before.incident_id, { reports: before.reports });
        }
        else if ((operation.fields || []).includes('text')) {

            await recomputeIncidentEmbedding(context, before.incident_id);
        }
    }

    for (const classification of operation.before.classifications || []) {

        await collections.classifications.updateOne({ _id: classification._id }, { $set: { reports: classification.reports } });
    }

    await collections.reportTranslations.deleteMany({ report_number: { $in: [operation.report_number, operation.other_report_number] } });

    if (operation.before.translations?.length) {

        await collections.reportTranslations.insertMany(operation.before.translations);
    }
}
