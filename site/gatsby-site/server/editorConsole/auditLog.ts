import { Filter } from "mongodb";
import { Context } from "../interfaces";
import { ADMIN_ONLY_COLLECTIONS, AUDIT_COLLECTION, AUDIT_DB, AuditEntry } from "../audit";
import { getUserNames } from "./common";

/**
 * The audit log, newest first, for the editor console's Change log panel. SEE: server/audit.ts
 *
 * Changes to users and subscriptions are shown to admins only.
 */

export interface AuditLogArgs {
    collection?: string | null;
    operation?: string | null;
    editor?: string | null;
    id?: string | null;
    mutation?: string | null;
    batch?: string | null;
    from?: Date | null;
    to?: Date | null;
    skip?: number | null;
    limit?: number | null;
}

/** The value `editor` takes to find changes made without logging in, such as public submissions. */
export const ANONYMOUS_EDITOR = 'anonymous';

const asJson = (value: unknown) => (value === undefined ? null : JSON.stringify(value));

export const findAuditLog = async (context: Context, args: AuditLogArgs) => {

    const log = context.client.db(AUDIT_DB).collection<AuditEntry>(AUDIT_COLLECTION);

    const isAdmin = !!context.user?.roles?.includes('admin');

    const visible: Filter<AuditEntry> = isAdmin ? {} : { collection: { $nin: ADMIN_ONLY_COLLECTIONS } };

    const filter: Filter<AuditEntry> = { ...visible };

    if (args.collection) {

        filter.collection = isAdmin || !ADMIN_ONLY_COLLECTIONS.includes(args.collection) ? args.collection : { $in: [] };
    }

    if (args.operation) filter.operation = args.operation as AuditEntry['operation'];

    if (args.editor) filter.editor = args.editor === ANONYMOUS_EDITOR ? null : args.editor;

    if (args.id) filter.id = args.id.trim();

    if (args.mutation) filter.mutation = args.mutation.trim();

    if (args.batch) filter.batch = args.batch.trim();

    if (args.from || args.to) {

        filter.at = {
            ...(args.from ? { $gte: args.from } : {}),
            ...(args.to ? { $lt: args.to } : {}),
        };
    }

    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);

    const [total, entries, collections, editorIds] = await Promise.all([
        log.countDocuments(filter),
        log.find(filter).sort({ at: -1, _id: -1 }).skip(Math.max(args.skip ?? 0, 0)).limit(limit).toArray(),
        log.distinct('collection', visible),
        log.distinct('editor', visible),
    ]);

    const names = await getUserNames(context.client, (editorIds as (string | null)[]).filter(Boolean) as string[]);

    return {
        total,
        collections: (collections as string[]).sort(),
        editors: (editorIds as (string | null)[])
            .filter(Boolean)
            .map((userId) => ({ userId: userId as string, name: names.get(userId as string)?.name ?? null }))
            .sort((a, b) => (a.name ?? a.userId).localeCompare(b.name ?? b.userId)),
        entries: entries.map((entry) => ({
            _id: entry._id!.toHexString(),
            at: entry.at.toISOString(),
            batch: entry.batch,
            mutation: entry.mutation,
            editor: entry.editor,
            editor_name: entry.editor ? names.get(entry.editor)?.name ?? null : null,
            source: entry.source,
            collection: entry.collection,
            operation: entry.operation,
            id: entry.id,
            title: entry.title,
            count: entry.count ?? null,
            filter: entry.filter ?? null,
            failed: !!entry.failed,
            changes: (entry.changes || []).map((change) => ({
                field: change.field,
                before: asJson(change.before),
                after: asJson(change.after),
            })),
        })),
    };
}
