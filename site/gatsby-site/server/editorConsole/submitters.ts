import { Context } from "../interfaces";
import { checkWindow, db, getUserNames, idRange, isBlank } from "./common";

/**
 * Submitter quality for the editor console: how each submitter's submissions were decided.
 *
 * A submitter is their account when they were logged in, otherwise the first name in
 * `submitters`. Decisions are counted in the period: an acceptance when the report was created
 * (every report is created by accepting a submission), a rejection at `rejected_at`. Pending
 * counts every submission still in the queue, whenever it arrived.
 *
 * Marks ("trusted" or "spam") are kept in `customData.submitter_marks`, out of the public
 * snapshots.
 */

// The same values as SUBMISSION_STATUS in server/fields/submissions.ts, which can't be imported
// here: the submission type imports this module to show marks in the review queue.
const SUBMISSION_STATUS = { rejected: 'rejected' } as const;

export const MARKS = ['trusted', 'spam'] as const;

export const KEY_TYPES = ['user', 'name'] as const;

const UNMARKABLE_NAMES = ['', 'anonymous'];

const normalizeName = (name: unknown) => (typeof name === 'string' ? name.trim().toLowerCase().replace(/\s+/g, ' ') : '');

type SubmitterFields = Record<string, unknown>;

const submitterOf = (doc: SubmitterFields) => {

    if (typeof doc.user === 'string' && doc.user) return { key_type: 'user', key: doc.user, label: null as string | null };

    const first = Array.isArray(doc.submitters) ? doc.submitters.find((name) => !isBlank(name)) : null;

    const key = normalizeName(first) || 'anonymous';

    return { key_type: 'name', key, label: (first as string | null)?.trim() || 'Anonymous' };
}

const pendingFilter = { status: { $ne: SUBMISSION_STATUS.rejected } };

const filterFor = (key_type: string, key: string) => key_type === 'user'
    ? { user: key }
    : { $or: [{ user: { $in: [null, ''] } }, { user: { $exists: false } }] };

const matchesName = (doc: SubmitterFields, key: string) => submitterOf(doc).key_type === 'name' && submitterOf(doc).key === key;

const REASON_LENGTH = 80;

export const findSubmitterQuality = async (context: Context, args: { from: Date, to: Date }) => {

    checkWindow(args.from, args.to);

    const collections = db(context.client);

    const [rejected, pending, accepted, marks] = await Promise.all([
        collections.submissions.find(
            { status: SUBMISSION_STATUS.rejected, rejected_at: { $gte: args.from, $lt: args.to } },
            { projection: { user: 1, submitters: 1, rejection_reason: 1 } }
        ).toArray(),
        collections.submissions.find(pendingFilter, { projection: { user: 1, submitters: 1 } }).toArray(),
        collections.reports.find(idRange(args.from, args.to), { projection: { user: 1, submitters: 1 } }).toArray(),
        collections.submitterMarks.find({}).toArray(),
    ]);

    type Row = { key_type: string, key: string, label: string | null, pending: number, accepted: number, rejected: number, duplicate_rejections: number, reasons: Map<string, number> };

    const rows = new Map<string, Row>();

    const rowFor = (doc: SubmitterFields) => {

        const submitter = submitterOf(doc);

        const id = `${submitter.key_type}:${submitter.key}`;

        if (!rows.has(id)) rows.set(id, { ...submitter, pending: 0, accepted: 0, rejected: 0, duplicate_rejections: 0, reasons: new Map() });

        return rows.get(id)!;
    }

    for (const doc of pending) rowFor(doc).pending++;

    for (const doc of accepted) rowFor(doc).accepted++;

    for (const doc of rejected) {

        const row = rowFor(doc);

        row.rejected++;

        const reason = typeof doc.rejection_reason === 'string' ? doc.rejection_reason.trim().replace(/\s+/g, ' ') : '';

        if (/duplicate/i.test(reason)) row.duplicate_rejections++;

        if (reason) {

            const short = reason.length > REASON_LENGTH ? reason.slice(0, REASON_LENGTH - 1) + '…' : reason;

            row.reasons.set(short, (row.reasons.get(short) || 0) + 1);
        }
    }

    const marksById = new Map(marks.map((mark) => [`${mark.key_type}:${mark.key}`, mark]));

    const names = await getUserNames(context.client, [
        ...[...rows.values()].filter((row) => row.key_type === 'user').map((row) => row.key),
        ...marks.map((mark) => mark.marked_by),
    ]);

    return [...rows.entries()]
        .map(([id, row]) => {

            const mark = marksById.get(id);

            const decided = row.accepted + row.rejected;

            return {
                key_type: row.key_type,
                key: row.key,
                name: row.key_type === 'user' ? (names.get(row.key)?.name ?? null) : row.label,
                pending: row.pending,
                accepted: row.accepted,
                rejected: row.rejected,
                acceptance_rate: decided ? row.accepted / decided : null,
                duplicate_rejections: row.duplicate_rejections,
                rejection_reasons: [...row.reasons.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([reason, count]) => ({ reason, count })),
                mark: mark?.mark ?? null,
                marked_by_name: mark ? (names.get(mark.marked_by)?.name ?? null) : null,
                marked_at: mark?.marked_at ?? null,
                can_mark: !(row.key_type === 'name' && UNMARKABLE_NAMES.includes(row.key)),
            };
        })
        .sort((a, b) => (b.pending + b.accepted + b.rejected) - (a.pending + a.accepted + a.rejected));
}

const checkSubmitter = (args: { key_type: string, key: string }) => {

    if (!KEY_TYPES.includes(args.key_type as typeof KEY_TYPES[number])) throw new Error(`Unknown key_type: ${args.key_type}`);

    if (args.key_type === 'name' && UNMARKABLE_NAMES.includes(normalizeName(args.key))) throw new Error('Anonymous submissions cannot be marked');

    return { key_type: args.key_type, key: args.key_type === 'name' ? normalizeName(args.key) : args.key };
}

export const setSubmitterMark = async (context: Context, args: { key_type: string, key: string, mark?: string | null }) => {

    const submitter = checkSubmitter(args);

    const marks = db(context.client).submitterMarks;

    if (!args.mark) {

        await marks.deleteOne(submitter);

        return { ok: true, message: null };
    }

    if (!MARKS.includes(args.mark as typeof MARKS[number])) throw new Error(`Unknown mark: ${args.mark}`);

    await marks.updateOne(submitter, { $set: { ...submitter, mark: args.mark, marked_by: context.user?.id ?? null, marked_at: new Date() } }, { upsert: true });

    return { ok: true, message: null };
}

/** Rejects every submission of one submitter that is still in the queue. */
export const rejectPendingSubmissions = async (context: Context, args: { key_type: string, key: string, reason: string }) => {

    const submitter = checkSubmitter(args);

    if (isBlank(args.reason)) throw new Error('Give a reason');

    const submissions = db(context.client).submissions;

    const candidates = await submissions.find({ ...pendingFilter, ...filterFor(submitter.key_type, submitter.key) }, { projection: { _id: 1, user: 1, submitters: 1 } }).toArray();

    const ids = candidates
        .filter((doc) => submitter.key_type === 'user' || matchesName(doc, submitter.key))
        .map((doc) => doc._id);

    if (ids.length) {

        await submissions.updateMany({ _id: { $in: ids } }, {
            $set: {
                status: SUBMISSION_STATUS.rejected,
                rejection_reason: args.reason.trim(),
                rejected_at: new Date(),
                rejected_by: context.user?.id ?? null,
            },
        });
    }

    return { ok: true, message: null, count: ids.length };
}

/** The marks of the given submitters, for showing them in the review queue. */
export const getSubmitterMarks = async (context: Context) => {

    const marks = await db(context.client).submitterMarks.find({}, { projection: { _id: 0, key_type: 1, key: 1, mark: 1 } }).toArray();

    return new Map(marks.map((mark) => [`${mark.key_type}:${mark.key}`, mark.mark as string]));
}

export const markFor = (marks: Map<string, string>, doc: SubmitterFields) => {

    const submitter = submitterOf(doc);

    return marks.get(`${submitter.key_type}:${submitter.key}`) ?? null;
}
