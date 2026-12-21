import { MongoClient } from "mongodb";
import { db, getDuplicateIncidentIds } from "./common";

/**
 * Incomplete incidents and reports: records missing information editors usually fill in.
 *
 * Each query computes every gap for every record, so the counts per gap always cover the
 * whole collection, then filters to the records that have all of the requested gaps.
 */

export const INCIDENT_GAPS = ['description', 'deployer', 'developer', 'harmed', 'date', 'image', 'single_report', 'classifications', 'todo'] as const;

export const REPORT_GAPS = ['image', 'text', 'date_published', 'language', 'authors'] as const;

const MAX_LIMIT = 200;

const nonBlankString = (path: string) => ({
    $cond: [
        { $eq: [{ $type: path }, 'string'] },
        { $gt: [{ $strLenCP: { $trim: { input: path } } }, 0] },
        false,
    ],
});

const listSize = (path: string) => ({ $cond: [{ $isArray: path }, { $size: path }, 0] });

const page = <T>(items: T[], skip?: number | null, limit?: number | null) => {

    const start = Math.max(0, skip ?? 0);

    const size = Math.min(MAX_LIMIT, Math.max(1, limit ?? 50));

    return items.slice(start, start + size);
}

const tally = <G extends string>(gapLists: G[][], gaps: readonly G[]) =>
    gaps.map((gap) => ({ gap, count: gapLists.filter((list) => list.includes(gap)).length }));

const assertGaps = (requested: string[], allowed: readonly string[]) => {

    const unknown = requested.filter((gap) => !allowed.includes(gap));

    if (unknown.length) {

        throw new Error(`Unknown gaps: ${unknown.join(', ')}`);
    }
}

export const findIncompleteIncidents = async (client: MongoClient, args: { gaps?: string[] | null, skip?: number | null, limit?: number | null }) => {

    const gaps = args.gaps ?? [];

    assertGaps(gaps, INCIDENT_GAPS);

    const collections = db(client);

    const [incidents, reportsWithImages, classified, duplicates] = await Promise.all([
        collections.incidents.aggregate([
            {
                $project: {
                    _id: 0,
                    incident_id: 1,
                    title: 1,
                    date: 1,
                    reports: 1,
                    has_description: nonBlankString('$description'),
                    has_date: nonBlankString('$date'),
                    deployers: listSize('$Alleged deployer of AI system'),
                    developers: listSize('$Alleged developer of AI system'),
                    harmed: listSize('$Alleged harmed or nearly harmed parties'),
                    has_todo: {
                        $cond: [
                            { $eq: [{ $type: '$editor_notes' }, 'string'] },
                            { $regexMatch: { input: '$editor_notes', regex: 'TODO', options: 'i' } },
                            false,
                        ],
                    },
                },
            },
        ]).toArray(),
        collections.reports.distinct('report_number', { image_url: { $type: 'string', $nin: ['', null] } }),
        collections.classifications.distinct('incidents'),
        getDuplicateIncidentIds(client),
    ]);

    const withImages = new Set(reportsWithImages.map(Number));

    const classifiedIds = new Set(classified.map(Number));

    const rows = incidents
        .filter((incident) => !duplicates.has(incident.incident_id))
        .map((incident) => {

            const reports: number[] = Array.isArray(incident.reports) ? incident.reports : [];

            const found: typeof INCIDENT_GAPS[number][] = [];

            if (!incident.has_description) found.push('description');
            if (!incident.deployers) found.push('deployer');
            if (!incident.developers) found.push('developer');
            if (!incident.harmed) found.push('harmed');
            if (!incident.has_date) found.push('date');
            if (!reports.some((number) => withImages.has(number))) found.push('image');
            if (reports.length === 1) found.push('single_report');
            if (!classifiedIds.has(incident.incident_id)) found.push('classifications');
            if (incident.has_todo) found.push('todo');

            return {
                incident_id: incident.incident_id as number,
                title: incident.title as string,
                date: incident.date as string,
                report_count: reports.length,
                gaps: found,
            };
        });

    const counts = tally(rows.map((row) => row.gaps), INCIDENT_GAPS);

    const matching = rows
        .filter((row) => row.gaps.length > 0 && gaps.every((gap) => row.gaps.includes(gap as typeof INCIDENT_GAPS[number])))
        .sort((a, b) => b.incident_id - a.incident_id);

    return { total: matching.length, counts, incidents: page(matching, args.skip, args.limit) };
}

export const findIncompleteReports = async (client: MongoClient, args: { gaps?: string[] | null, skip?: number | null, limit?: number | null }) => {

    const gaps = args.gaps ?? [];

    assertGaps(gaps, REPORT_GAPS);

    const collections = db(client);

    const [reports, incidents] = await Promise.all([
        collections.reports.aggregate([
            // Variants are reports with no title, URL or source domain, and they have neither images
            // nor authors by design. SEE: FIND_VARIANTS in src/graphql/variants.js
            {
                $match: {
                    title: { $type: 'string', $nin: [''] },
                    url: { $type: 'string', $nin: [''] },
                    source_domain: { $type: 'string', $nin: [''] },
                },
            },
            {
                $project: {
                    _id: 0,
                    report_number: 1,
                    title: 1,
                    url: 1,
                    image_url: 1,
                    cloudinary_id: 1,
                    has_image: nonBlankString('$image_url'),
                    has_text: { $or: [nonBlankString('$text'), nonBlankString('$plain_text')] },
                    has_date_published: { $in: [{ $type: '$date_published' }, ['string', 'date']] },
                    has_language: nonBlankString('$language'),
                    authors: listSize('$authors'),
                },
            },
        ]).toArray(),
        collections.incidents.find({}, { projection: { _id: 0, incident_id: 1, reports: 1 } }).toArray(),
    ]);

    const incidentsByReport = new Map<number, number[]>();

    for (const incident of incidents) {

        for (const number of (incident.reports || []) as number[]) {

            incidentsByReport.set(number, [...(incidentsByReport.get(number) || []), incident.incident_id as number]);
        }
    }

    const rows = reports.map((report) => {

        const found: typeof REPORT_GAPS[number][] = [];

        if (!report.has_image) found.push('image');
        if (!report.has_text) found.push('text');
        if (!report.has_date_published) found.push('date_published');
        if (!report.has_language) found.push('language');
        if (!report.authors) found.push('authors');

        return {
            report_number: report.report_number as number,
            title: report.title as string,
            url: report.url as string,
            image_url: (report.image_url as string) || null,
            cloudinary_id: (report.cloudinary_id as string) || null,
            incident_ids: incidentsByReport.get(report.report_number) || [],
            gaps: found,
        };
    });

    const counts = tally(rows.map((row) => row.gaps), REPORT_GAPS);

    const matching = rows
        .filter((row) => row.gaps.length > 0 && gaps.every((gap) => row.gaps.includes(gap as typeof REPORT_GAPS[number])))
        .sort((a, b) => b.report_number - a.report_number);

    return { total: matching.length, counts, reports: page(matching, args.skip, args.limit) };
}
