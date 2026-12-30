import { GraphQLResolveInfo } from 'graphql';
import { Collection, Document, MongoClient, ObjectId } from 'mongodb';
import { Context } from './interfaces';

/**
 * The audit log: one record for each record the API creates, changes or deletes.
 *
 * Every mutation runs with a database client that notes each write it makes (SEE:
 * `auditedClient`). For each record a write touched, the log keeps who made the change, when,
 * through which mutation, and each field's value before and after. A deleted record keeps all
 * of its fields, so it can be restored. Writes from one mutation share a `batch` ID.
 *
 * This covers every collection the API writes, including writes made by custom mutations
 * (accepting a submission, linking reports to incidents, merges), without each of them having
 * to record its own changes. Writes made outside the API, such as by migrations, the
 * translator or the notification jobs, are not recorded.
 */

export const AUDIT_DB = 'history';

export const AUDIT_COLLECTION = 'audit_log';

/** At most this many records are logged one by one for a single write; more are summarized. */
export const MAX_RECORDS_PER_WRITE = 2000;

/** Values longer than this, as JSON, are cut short so a log entry stays well under MongoDB's 16MB. */
const MAX_VALUE_LENGTH = 200_000;

/** Fields whose values are never copied into the log; only that they changed. */
const REDACTED_FIELD = /password|secret|token|hash|salt/i;

/** Fields too large to be worth copying, such as embedding vectors. */
const OMITTED_FIELDS = new Set(['embedding']);

/** Fields that change on almost every save; a write that changed only these isn't logged. */
const BOOKKEEPING_FIELDS = new Set(['date_modified', 'epoch_date_modified']);

/**
 * Collections whose writes aren't logged: logs of their own (the history copies and this log),
 * notifications queued for sending, per-request usage counters and login accounts.
 */
const isSkipped = (database: string, collection: string) =>
    database === AUDIT_DB
    || database === 'auth'
    || (database === 'customData' && ['notifications', 'api_usage'].includes(collection));

/** Collections only admins can read in the log, as they hold users' details. */
export const ADMIN_ONLY_COLLECTIONS = ['customData.users', 'customData.subscriptions'];

export type AuditOperation = 'insert' | 'update' | 'delete' | 'bulk';

export interface AuditChange {
    field: string;
    before?: unknown;
    after?: unknown;
}

export interface AuditEntry {
    _id?: ObjectId;
    at: Date;
    batch: string;
    mutation: string;
    editor: string | null;
    source: 'website' | 'api_token' | 'script';
    collection: string;
    operation: AuditOperation;
    id: string | null;
    title: string | null;
    changes: AuditChange[];
    /** For a write that touched more records than are logged one by one. */
    count?: number;
    filter?: string;
    failed?: boolean;
}

const json = (value: unknown) => {

    try {

        return JSON.stringify(value) ?? 'undefined';
    }
    catch {

        return String(value);
    }
}

const same = (a: unknown, b: unknown) => json(a) === json(b);

/** A value as the log keeps it. */
const logged = (field: string, value: unknown) => {

    if (value === undefined) return undefined;

    if (REDACTED_FIELD.test(field)) return '[redacted]';

    if (OMITTED_FIELDS.has(field)) return '[omitted]';

    const text = json(value);

    if (text.length > MAX_VALUE_LENGTH) {

        return { truncated: true, start: text.slice(0, 2000) };
    }

    return value;
}

/** The fields that differ between two versions of a record. */
export const diffRecords = (before: Document | null, after: Document | null): AuditChange[] => {

    const fields = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);

    fields.delete('_id');

    const changes: AuditChange[] = [];

    for (const field of [...fields].sort()) {

        const old = before?.[field];

        const value = after?.[field];

        if (!same(old, value)) {

            // A field that was absent before or after is left out, rather than saved as null
            changes.push({
                field,
                ...(old !== undefined ? { before: logged(field, old) } : {}),
                ...(value !== undefined ? { after: logged(field, value) } : {}),
            });
        }
    }

    return changes;
}

/** How a record is named in the log: its number or ID where it has one, otherwise its `_id`. */
export const recordId = (collection: string, doc: Document) => {

    const id = doc.incident_id ?? doc.report_number ?? doc.entity_id ?? doc.userId ?? doc._id;

    const key = id instanceof ObjectId ? id.toHexString() : id == null ? null : String(id);

    return collection.startsWith('translations.') && doc.language && key ? `${key}/${doc.language}` : key;
}

const recordTitle = (doc: Document) => {

    const name = [doc.first_name, doc.last_name].filter(Boolean).join(' ');

    const title = doc.title ?? doc.name ?? doc.namespace ?? doc.url ?? (name || null);

    return typeof title === 'string' ? title.slice(0, 200) : null;
}

/** Collects the changes one mutation makes, and saves them when it finishes. */
export class AuditRecorder {

    readonly batch = new ObjectId().toHexString();

    readonly entries: AuditEntry[] = [];

    failed = false;

    constructor(
        private readonly client: MongoClient,
        private readonly mutation: string,
        private readonly user: Context['user'],
        private readonly source: AuditEntry['source'] = user?.viaApiToken ? 'api_token' : 'website',
    ) { }

    private entry(collection: string, operation: AuditOperation, doc: Document, changes: AuditChange[]): AuditEntry {

        return {
            at: new Date(),
            batch: this.batch,
            mutation: this.mutation,
            editor: this.user?.id ?? null,
            source: this.source,
            collection,
            operation,
            id: recordId(collection, doc),
            title: recordTitle(doc),
            changes,
        };
    }

    /** Notes what happened to each record, given its versions before and after a write. */
    compare(collection: string, before: Document[], after: Document[]) {

        const key = (doc: Document) => json(doc._id);

        const afterById = new Map(after.map((doc) => [key(doc), doc]));

        const beforeIds = new Set(before.map(key));

        for (const old of before) {

            const current = afterById.get(key(old));

            if (!current) {

                this.entries.push(this.entry(collection, 'delete', old, diffRecords(old, null)));
            }
            else {

                const changes = diffRecords(old, current);

                if (changes.some((change) => !BOOKKEEPING_FIELDS.has(change.field))) {

                    this.entries.push(this.entry(collection, 'update', current, changes));
                }
            }
        }

        for (const doc of after) {

            if (!beforeIds.has(key(doc))) {

                // A new record's values are the record itself, so they aren't copied.
                this.entries.push(this.entry(collection, 'insert', doc, []));
            }
        }
    }

    /** Notes a write that touched too many records to log one by one. */
    summarize(collection: string, filter: unknown, count: number) {

        this.entries.push({
            ...this.entry(collection, 'bulk', {}, []),
            count,
            filter: json(filter).slice(0, 2000),
        });
    }

    async save() {

        if (this.entries.length === 0) return;

        const entries = this.failed ? this.entries.map((entry) => ({ ...entry, failed: true })) : this.entries;

        try {

            await this.client.db(AUDIT_DB).collection<AuditEntry>(AUDIT_COLLECTION).insertMany(entries, { ordered: false });
        }
        catch (error) {

            // A change is never refused because it couldn't be logged.
            console.error(`Could not save the audit log of ${this.mutation}`, error);
        }
    }
}

type Filter = Document;

/**
 * A collection whose writes are noted by `recorder`. Each write reads the records it will touch
 * first, makes the write, then reads them again.
 */
const auditedCollection = (raw: Collection, name: string, recorder: AuditRecorder): Collection => {

    const snapshot = async (filter: Filter | null, options: any, single: boolean) => {

        if (!filter) return { docs: [] as Document[], over: false };

        const session = options?.session;

        if (single) {

            const doc = await raw.findOne(filter, { session, sort: options?.sort });

            return { docs: doc ? [doc] : [], over: false };
        }

        const docs = await raw.find(filter, { session }).limit(MAX_RECORDS_PER_WRITE + 1).toArray();

        return { docs, over: docs.length > MAX_RECORDS_PER_WRITE };
    }

    const reread = (ids: unknown[], options: any) =>
        ids.length ? raw.find({ _id: { $in: ids as any[] } }, { session: options?.session }).toArray() : Promise.resolve([]);

    /** Runs a write that changes the records `filter` matches, and notes what changed. */
    const tracked = async <T>(filter: Filter, options: any, single: boolean, write: () => Promise<T>, newIds: (result: any) => unknown[] = () => []) => {

        const before = await snapshot(filter, options, single);

        const result = await write();

        if (before.over) {

            recorder.summarize(name, filter, (result as any)?.modifiedCount ?? (result as any)?.deletedCount ?? before.docs.length);

            return result;
        }

        const after = await reread([...before.docs.map((doc) => doc._id), ...newIds(result)], options);

        recorder.compare(name, before.docs, after);

        return result;
    }

    const upserted = (result: any) => (result?.upsertedId ? [result.upsertedId] : []);

    const writes: Record<string, (...args: any[]) => Promise<any>> = {

        insertOne: async (doc: Document, options?: any) => {

            const result = await raw.insertOne(doc, options);

            recorder.compare(name, [], [{ ...doc, _id: result.insertedId }]);

            return result;
        },

        insertMany: async (docs: Document[], options?: any) => {

            const result = await raw.insertMany(docs, options);

            const inserted = docs.map((doc, index) => ({ ...doc, _id: result.insertedIds[index] }));

            if (inserted.length > MAX_RECORDS_PER_WRITE) recorder.summarize(name, null, inserted.length);

            else recorder.compare(name, [], inserted);

            return result;
        },

        updateOne: (filter: Filter, update: any, options?: any) =>
            tracked(filter, options, true, () => raw.updateOne(filter, update, options), upserted),

        replaceOne: (filter: Filter, replacement: Document, options?: any) =>
            tracked(filter, options, true, () => raw.replaceOne(filter, replacement, options), upserted),

        updateMany: (filter: Filter, update: any, options?: any) =>
            tracked(filter, options, false, () => raw.updateMany(filter, update, options), upserted),

        deleteOne: (filter: Filter, options?: any) =>
            tracked(filter, options, true, () => raw.deleteOne(filter, options)),

        deleteMany: (filter: Filter, options?: any) =>
            tracked(filter, options, false, () => raw.deleteMany(filter, options)),

        findOneAndUpdate: (filter: Filter, update: any, options?: any) =>
            tracked(filter, options, true, () => raw.findOneAndUpdate(filter, update, options ?? {}), (result: any) => {
                const doc = result?.value ?? result;
                return doc?._id ? [doc._id] : [];
            }),

        findOneAndReplace: (filter: Filter, replacement: Document, options?: any) =>
            tracked(filter, options, true, () => raw.findOneAndReplace(filter, replacement, options ?? {}), (result: any) => {
                const doc = result?.value ?? result;
                return doc?._id ? [doc._id] : [];
            }),

        findOneAndDelete: (filter: Filter, options?: any) =>
            tracked(filter, options, true, () => raw.findOneAndDelete(filter, options ?? {})),

        bulkWrite: async (operations: any[], options?: any) => {

            const filters = operations.flatMap((operation) => {
                const [kind] = Object.keys(operation);
                return kind === 'insertOne' ? [] : [operation[kind].filter];
            });

            const inserted = operations.filter((operation) => operation.insertOne).map((operation) => operation.insertOne.document);

            const filter = filters.length ? { $or: filters } : null;

            const before = await snapshot(filter, options, false);

            const result = await raw.bulkWrite(operations, options);

            if (before.over) {

                recorder.summarize(name, filter, result.modifiedCount + result.deletedCount + result.insertedCount);

                return result;
            }

            const ids = [
                ...before.docs.map((doc) => doc._id),
                ...Object.values(result.upsertedIds || {}),
                ...Object.values(result.insertedIds || {}),
            ];

            const after = await reread(ids, options);

            // Inserted records may also match a filter in the batch; they are still new.
            recorder.compare(name, before.docs.filter((doc) => !inserted.some((added) => same(added._id, doc._id))), after);

            return result;
        },
    };

    return new Proxy(raw, {
        get(target, property, receiver) {

            if (typeof property === 'string' && writes[property]) return writes[property];

            const value = Reflect.get(target, property, receiver);

            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
}

/** A client whose writes, outside the collections in `isSkipped`, are noted by `recorder`. */
export const auditedClient = (client: MongoClient, recorder: AuditRecorder): MongoClient =>

    new Proxy(client, {
        get(target, property, receiver) {

            if (property === 'db') {

                return (databaseName?: string, options?: any) => {

                    const database = target.db(databaseName, options);

                    return new Proxy(database, {
                        get(dbTarget, dbProperty, dbReceiver) {

                            if (dbProperty === 'collection') {

                                return (collectionName: string, collectionOptions?: any) => {

                                    const collection = dbTarget.collection(collectionName, collectionOptions);

                                    return isSkipped(dbTarget.databaseName, collectionName)
                                        ? collection
                                        : auditedCollection(collection, `${dbTarget.databaseName}.${collectionName}`, recorder);
                                };
                            }

                            const value = Reflect.get(dbTarget, dbProperty, dbReceiver);

                            return typeof value === 'function' ? value.bind(dbTarget) : value;
                        },
                    });
                };
            }

            const value = Reflect.get(target, property, receiver);

            return typeof value === 'function' ? value.bind(target) : value;
        },
    });

/**
 * Runs every mutation with an audited client, and saves its log entries when it finishes,
 * whether or not it succeeded: a mutation that fails part way may already have changed records.
 * Listed after the permission rules in `server/local.ts`, so refused mutations never run here.
 */
export const auditMiddleware = {
    Mutation: async (resolve: any, root: unknown, args: unknown, context: Context, info: GraphQLResolveInfo) => {

        const recorder = new AuditRecorder(context.client, info.fieldName, context.user);

        try {

            return await resolve(root, args, { ...context, client: auditedClient(context.client, recorder) }, info);
        }
        catch (error) {

            recorder.failed = true;

            throw error;
        }
        finally {

            await recorder.save();
        }
    },
};
