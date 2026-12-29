import { Context } from "../interfaces";
import { db } from "./common";

/**
 * Possible duplicate incidents and reports, for the editor console.
 *
 * Incidents pair up when
 * - their stored text similarity (`nlp_similar_incidents`) reaches the threshold,
 * - they hold different reports with the same address, or
 * - they have the same date and the same deployers and harmed parties.
 *
 * Reports pair up when their addresses match once tracking parameters, the scheme, `www.` and
 * a trailing slash are ignored, or when their titles match.
 *
 * Pairs an editor dismissed, pairs already recorded as duplicates, and pairs an editor marked
 * dissimilar are left out.
 */

export const KINDS = ['incidents', 'reports'] as const;

export type Kind = typeof KINDS[number];

const TRACKING_PARAMETER = /^(utm_|fbclid$|gclid$|mc_cid$|mc_eid$|ref$|ref_src$|cmpid$|ocid$|smid$|igshid$)/i;

const MIN_TITLE_LENGTH = 25;

const MAX_GROUP = 20;

export const normalizeUrl = (url?: string | null) => {

    if (!url || typeof url !== 'string') return null;

    try {

        const parsed = new URL(url.trim());

        const params = [...parsed.searchParams.entries()]
            .filter(([name]) => !TRACKING_PARAMETER.test(name))
            .sort(([a], [b]) => a.localeCompare(b));

        const query = params.length ? '?' + new URLSearchParams(params).toString() : '';

        return (parsed.hostname.replace(/^www\./i, '') + parsed.pathname.replace(/\/+$/, '') + query).toLowerCase();
    }
    catch {

        return url.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[#].*$/, '').replace(/\/+$/, '');
    }
}

export const normalizeTitle = (title?: string | null) => {

    if (!title || typeof title !== 'string') return null;

    const normalized = title.toLowerCase().replace(/\s+/g, ' ').replace(/^[\s"'“”‘’]+|[\s"'“”‘’.!?]+$/g, '');

    return normalized.length >= MIN_TITLE_LENGTH ? normalized : null;
}

export const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

const getDismissed = async (context: Context, kind: Kind) => {

    const dismissals = await db(context.client).duplicateDismissals.find({ kind }, { projection: { pair: 1 } }).toArray();

    return new Set(dismissals.map((dismissal) => pairKey(dismissal.pair[0], dismissal.pair[1])));
}

/** Calls `add` for every pair in each group of record numbers, skipping oversized groups. */
const pairsWithin = (groups: Iterable<number[]>, add: (a: number, b: number) => void) => {

    for (const group of groups) {

        const members = [...new Set(group)];

        if (members.length < 2 || members.length > MAX_GROUP) continue;

        for (let i = 0; i < members.length; i++) {

            for (let j = i + 1; j < members.length; j++) {

                add(members[i], members[j]);
            }
        }
    }
}

const groupBy = <T>(items: T[], key: (item: T) => string | null) => {

    const groups = new Map<string, T[]>();

    for (const item of items) {

        const k = key(item);

        if (k) groups.set(k, [...(groups.get(k) || []), item]);
    }

    return groups;
}

interface Candidate { a: number, b: number, reasons: Set<string>, similarity: number | null }

const collect = () => {

    const candidates = new Map<string, Candidate>();

    const add = (a: number, b: number, reason: string, similarity: number | null = null) => {

        if (a === b) return;

        const key = pairKey(a, b);

        const candidate = candidates.get(key) || { a: Math.min(a, b), b: Math.max(a, b), reasons: new Set<string>(), similarity: null };

        candidate.reasons.add(reason);

        if (similarity !== null) candidate.similarity = Math.max(candidate.similarity ?? 0, similarity);

        candidates.set(key, candidate);
    }

    return { candidates, add };
}

const rank = (list: Candidate[]) => list.sort((x, y) =>
    (y.similarity ?? 0) - (x.similarity ?? 0) || y.reasons.size - x.reasons.size || y.b - x.b
);

const findIncidentCandidates = async (context: Context, threshold: number) => {

    const collections = db(context.client);

    const [incidents, reports, duplicates, dismissed] = await Promise.all([
        collections.incidents.find({}, {
            projection: {
                _id: 0, incident_id: 1, title: 1, date: 1, reports: 1, nlp_similar_incidents: 1, editor_dissimilar_incidents: 1,
                'Alleged deployer of AI system': 1, 'Alleged harmed or nearly harmed parties': 1,
            },
        }).toArray(),
        collections.reports.find({}, { projection: { _id: 0, report_number: 1, url: 1 } }).toArray(),
        collections.duplicates.find({}).toArray(),
        getDismissed(context, 'incidents'),
    ]);

    const retired = new Set(duplicates.map((duplicate) => duplicate.duplicate_incident_number as number));

    const recorded = new Set(duplicates.map((duplicate) => pairKey(duplicate.duplicate_incident_number, duplicate.true_incident_number)));

    const active = incidents.filter((incident) => !retired.has(incident.incident_id));

    const byId = new Map(active.map((incident) => [incident.incident_id as number, incident]));

    const { candidates, add } = collect();

    for (const incident of active) {

        for (const similar of (incident.nlp_similar_incidents || []) as { incident_id?: number, similarity?: number }[]) {

            if (similar?.incident_id != null && typeof similar.similarity === 'number' && similar.similarity >= threshold && byId.has(similar.incident_id)) {

                add(incident.incident_id, similar.incident_id, 'similar_text', similar.similarity);
            }
        }
    }

    const incidentsByReport = new Map<number, number[]>();

    for (const incident of active) {

        for (const number of (incident.reports || []) as number[]) {

            incidentsByReport.set(number, [...(incidentsByReport.get(number) || []), incident.incident_id]);
        }
    }

    // Different reports with the same address, held by different incidents. The same report in
    // two incidents is deliberate and is not a reason.
    for (const sameUrl of groupBy(reports, (report) => normalizeUrl(report.url)).values()) {

        const numbers = [...new Set(sameUrl.map((report) => report.report_number as number))];

        if (numbers.length < 2 || numbers.length > MAX_GROUP) continue;

        for (let i = 0; i < numbers.length; i++) {

            for (let j = i + 1; j < numbers.length; j++) {

                for (const a of incidentsByReport.get(numbers[i]) || []) {

                    for (const b of incidentsByReport.get(numbers[j]) || []) {

                        add(a, b, 'shared_url');
                    }
                }
            }
        }
    }

    const sortedList = (value: unknown) => (Array.isArray(value) && value.length ? [...value].sort().join('|') : null);

    const sameDateAndEntities = groupBy(active, (incident) => {

        const deployers = sortedList(incident['Alleged deployer of AI system']);

        const harmed = sortedList(incident['Alleged harmed or nearly harmed parties']);

        return incident.date && deployers && harmed ? `${incident.date}#${deployers}#${harmed}` : null;
    });

    pairsWithin([...sameDateAndEntities.values()].map((group) => group.map((incident) => incident.incident_id as number)), (a, b) => add(a, b, 'same_date_entities'));

    const declined = (a: number, b: number) =>
        ((byId.get(a)?.editor_dissimilar_incidents || []) as number[]).includes(b) ||
        ((byId.get(b)?.editor_dissimilar_incidents || []) as number[]).includes(a);

    const list = rank([...candidates.entries()]
        .filter(([key, { a, b }]) => !dismissed.has(key) && !recorded.has(key) && !declined(a, b))
        .map(([, candidate]) => candidate));

    const ref = (id: number) => {

        const incident = byId.get(id)!;

        return { incident_id: id, title: incident.title, date: incident.date, report_numbers: incident.reports || [] };
    }

    return list.map((candidate) => ({
        key: pairKey(candidate.a, candidate.b),
        kind: 'incidents',
        a: ref(candidate.a),
        b: ref(candidate.b),
        reasons: [...candidate.reasons],
        similarity: candidate.similarity,
    }));
}

const findReportCandidates = async (context: Context) => {

    const collections = db(context.client);

    const [reports, incidents, dismissed] = await Promise.all([
        collections.reports.find(
            { title: { $type: 'string', $nin: [''] }, url: { $type: 'string', $nin: [''] } },
            { projection: { _id: 0, report_number: 1, title: 1, url: 1, date_published: 1 } }
        ).toArray(),
        collections.incidents.find({}, { projection: { _id: 0, incident_id: 1, reports: 1 } }).toArray(),
        getDismissed(context, 'reports'),
    ]);

    const byNumber = new Map(reports.map((report) => [report.report_number as number, report]));

    const incidentsByReport = new Map<number, number[]>();

    for (const incident of incidents) {

        for (const number of (incident.reports || []) as number[]) {

            incidentsByReport.set(number, [...(incidentsByReport.get(number) || []), incident.incident_id as number]);
        }
    }

    const { candidates, add } = collect();

    const numbersIn = (groups: Map<string, typeof reports>) => [...groups.values()].map((group) => group.map((report) => report.report_number as number));

    pairsWithin(numbersIn(groupBy(reports, (report) => normalizeUrl(report.url))), (a, b) => add(a, b, 'same_url'));

    pairsWithin(numbersIn(groupBy(reports, (report) => normalizeTitle(report.title))), (a, b) => add(a, b, 'same_title'));

    const list = rank([...candidates.entries()].filter(([key]) => !dismissed.has(key)).map(([, candidate]) => candidate));

    const ref = (number: number) => {

        const report = byNumber.get(number)!;

        const date = report.date_published instanceof Date ? report.date_published.toISOString().slice(0, 10) : report.date_published;

        return { report_number: number, title: report.title, url: report.url, date, incident_ids: incidentsByReport.get(number) || [] };
    }

    return list.map((candidate) => ({
        key: pairKey(candidate.a, candidate.b),
        kind: 'reports',
        a: ref(candidate.a),
        b: ref(candidate.b),
        reasons: [...candidate.reasons],
        similarity: null,
    }));
}

export const findDuplicateCandidates = async (context: Context, args: { kind: string, threshold?: number | null, skip?: number | null, limit?: number | null }) => {

    if (!KINDS.includes(args.kind as Kind)) {

        throw new Error(`Unknown kind: ${args.kind}`);
    }

    const threshold = args.threshold ?? 0.95;

    if (threshold <= 0 || threshold > 1) {

        throw new Error('threshold must be above 0 and at most 1');
    }

    const all = args.kind === 'incidents' ? await findIncidentCandidates(context, threshold) : await findReportCandidates(context);

    const start = Math.max(0, args.skip ?? 0);

    const size = Math.min(200, Math.max(1, args.limit ?? 50));

    return { total: all.length, candidates: all.slice(start, start + size) };
}

export const dismissDuplicateCandidate = async (context: Context, args: { kind: string, a: number, b: number }) => {

    if (!KINDS.includes(args.kind as Kind)) {

        throw new Error(`Unknown kind: ${args.kind}`);
    }

    if (args.a === args.b) {

        throw new Error('A record cannot be a duplicate of itself');
    }

    const pair = [Math.min(args.a, args.b), Math.max(args.a, args.b)];

    await db(context.client).duplicateDismissals.updateOne(
        { kind: args.kind, pair },
        { $set: { kind: args.kind, pair, dismissed_by: context.user?.id ?? null, dismissed_at: new Date() } },
        { upsert: true }
    );

    return { ok: true, message: null };
}
