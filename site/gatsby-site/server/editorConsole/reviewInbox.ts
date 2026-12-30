import { Context } from "../interfaces";
import { SUBMISSION_STATUS } from "../fields/submissions";
import { db, getDuplicateIncidentIds } from "./common";

/**
 * Everything waiting for an editor, in one queue, for the editor console's Review inbox panel.
 *
 * Each kind of item is also reviewed on its own page; the inbox links there. Items are listed
 * oldest first, by how long each has waited:
 *
 * - submissions pending review, since they were submitted;
 * - reports readers flagged, and incidents readers marked as not similar, since the record
 *   last changed (the time of a flag isn't stored);
 * - variants not yet approved or rejected, since they were submitted;
 * - news digest articles matched in the last 14 days that nobody has submitted or dismissed,
 *   since they were published;
 * - classifications not yet published, since they were created.
 */

export const INBOX_LIMIT_PER_KIND = 300;

const NEWS_DIGEST_DAYS = 14;

const isoDate = (value: unknown) => {

    if (!value) return null;

    const date = value instanceof Date ? value : new Date(value as string);

    return isNaN(date.getTime()) ? null : date.toISOString();
}

interface InboxItem {
    kind: string;
    id: string;
    title: string | null;
    detail: string | null;
    since: string | null;
    link: string;
}

export const findReviewInbox = async (context: Context, now = new Date()) => {

    const collections = db(context.client);

    const candidates = context.client.db('aiidprod').collection('candidates');

    const pending = { $or: [{ status: { $exists: false } }, { status: null }, { status: SUBMISSION_STATUS.pendingReview }] };

    const variants = {
        $and: [
            { $or: [{ title: '' }, { url: '' }, { source_domain: '' }] },
            { tags: { $nin: ['variant:approved', 'variant:rejected'] } },
        ],
    };

    const days = Array.from({ length: NEWS_DIGEST_DAYS }, (_, i) => new Date(now.getTime() - 86400000 * i).toISOString().slice(0, 10));

    const matched = { match: true, dismissed: { $ne: true }, date_published: { $in: days } };

    const limit = INBOX_LIMIT_PER_KIND;

    const [submissions, flagged, similar, variantReports, articles, classifications, retired] = await Promise.all([
        collections.submissions.find(pending, { projection: { title: 1, url: 1, source_domain: 1, date_submitted: 1, incident_ids: 1 } }).sort({ date_submitted: 1 }).toArray(),
        collections.reports.find({ flag: true }, { projection: { report_number: 1, title: 1, source_domain: 1, date_modified: 1 } }).toArray(),
        collections.incidents.find({ 'flagged_dissimilar_incidents.0': { $exists: true } }, { projection: { incident_id: 1, title: 1, flagged_dissimilar_incidents: 1, date_modified: 1 } }).toArray(),
        collections.reports.find(variants, { projection: { report_number: 1, text: 1, date_submitted: 1, date_modified: 1 } }).toArray(),
        candidates.find(matched, { projection: { url: 1, title: 1, date_published: 1, similarity: 1 } }).toArray(),
        collections.classifications.find({ publish: false }, { projection: { namespace: 1, incidents: 1, reports: 1 } }).toArray(),
        getDuplicateIncidentIds(context.client),
    ]);

    // News digest articles someone already submitted or added are no longer waiting
    const urls = articles.map((article) => article.url as string).filter(Boolean);

    const [submittedUrls, reportedUrls] = urls.length
        ? await Promise.all([
            collections.submissions.distinct('url', { url: { $in: urls } }),
            collections.reports.distinct('url', { url: { $in: urls } }),
        ])
        : [[], []];

    const taken = new Set([...submittedUrls, ...reportedUrls]);

    const items: Record<string, InboxItem[]> = {
        submission: submissions.map((submission) => ({
            kind: 'submission',
            id: submission._id.toHexString(),
            title: submission.title ?? null,
            detail: submission.incident_ids?.length ? `#${submission.incident_ids.join(', #')}` : submission.source_domain ?? null,
            since: isoDate(submission.date_submitted),
            link: `/apps/submitted/?editSubmission=${submission._id.toHexString()}`,
        })),
        flagged_report: flagged.map((report) => ({
            kind: 'flagged_report',
            id: String(report.report_number),
            title: report.title ?? null,
            detail: report.source_domain ?? null,
            since: isoDate(report.date_modified),
            link: '/apps/editor/?panel=flagged',
        })),
        similarity_flag: similar
            .filter((incident) => !retired.has(incident.incident_id))
            .map((incident) => ({
                kind: 'similarity_flag',
                id: String(incident.incident_id),
                title: incident.title ?? null,
                detail: `#${[...new Set(incident.flagged_dissimilar_incidents as number[])].join(', #')}`,
                since: isoDate(incident.date_modified),
                link: '/apps/editor/?panel=flagged',
            })),
        variant: variantReports.map((report) => ({
            kind: 'variant',
            id: String(report.report_number),
            title: typeof report.text === 'string' ? report.text.slice(0, 160) : null,
            detail: null,
            since: isoDate(report.date_submitted ?? report.date_modified),
            link: '/apps/variants/',
        })),
        news_article: articles
            .filter((article) => !taken.has(article.url))
            .map((article) => ({
                kind: 'news_article',
                id: article._id.toHexString(),
                title: article.title ?? article.url ?? null,
                detail: article.url ?? null,
                since: isoDate(article.date_published),
                link: '/apps/newsdigest/',
            })),
        classification: classifications.map((classification) => ({
            kind: 'classification',
            id: classification._id.toHexString(),
            title: classification.namespace ?? null,
            detail: classification.incidents?.length ? `#${classification.incidents.join(', #')}` : null,
            since: isoDate(classification._id.getTimestamp()),
            link: classification.incidents?.length ? `/cite/${classification.incidents[0]}/` : '/apps/classifications/',
        })),
    };

    const byAge = (a: InboxItem, b: InboxItem) => (a.since ?? '9999').localeCompare(b.since ?? '9999');

    return {
        counts: Object.entries(items).map(([kind, list]) => ({ kind, count: list.length })),
        items: Object.values(items).flatMap((list) => [...list].sort(byAge).slice(0, limit)).sort(byAge),
    };
}
