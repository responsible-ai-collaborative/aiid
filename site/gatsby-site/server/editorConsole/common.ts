import { MongoClient, ObjectId } from "mongodb";
import { DBIncident } from "../interfaces";

/**
 * Shared helpers for the editor console (SEE: server/fields/editorConsole.ts).
 *
 * Time windows over the history collections filter on `_id`: every history
 * entry's ObjectId is generated when it is inserted, so it carries the time of
 * the save, and `_id` is indexed. Not every entry has a `created_at` (those
 * written by `promoteSubmissionToReport` don't), and `date_modified` is a copy
 * of the record's own field rather than the time of the save.
 */
export const objectIdAt = (date: Date) => ObjectId.createFromTime(Math.floor(date.getTime() / 1000));

export const idRange = (from?: Date | null, to?: Date | null) => {

    const range: Record<string, ObjectId> = {};

    if (from) range.$gte = objectIdAt(from);

    if (to) range.$lt = objectIdAt(to);

    return Object.keys(range).length ? { _id: range } : {};
}

export const savedAt = (doc: { _id?: ObjectId }) => doc._id ? doc._id.getTimestamp() : null;

/** The entity fields of an incident, as stored. */
export const ENTITY_FIELDS = [
    'Alleged deployer of AI system',
    'Alleged developer of AI system',
    'Alleged harmed or nearly harmed parties',
    'implicated_systems',
] as const;

export type EntityField = typeof ENTITY_FIELDS[number];

export const db = (client: MongoClient) => ({
    incidents: client.db('aiidprod').collection<DBIncident>('incidents'),
    reports: client.db('aiidprod').collection('reports'),
    entities: client.db('aiidprod').collection('entities'),
    classifications: client.db('aiidprod').collection('classifications'),
    duplicates: client.db('aiidprod').collection('duplicates'),
    submissions: client.db('aiidprod').collection('submissions'),
    incidentsHistory: client.db('history').collection('incidents'),
    reportsHistory: client.db('history').collection('reports'),
    // Kept out of `aiidprod` and `translations`, which the public snapshots export in full.
    // SEE: site/db-backup/bin/backup.sh
    incidentOperations: client.db('history').collection('incident_operations'),
    duplicateDismissals: client.db('customData').collection('duplicate_dismissals'),
    submitterMarks: client.db('customData').collection('submitter_marks'),
    users: client.db('customData').collection('users'),
    subscriptions: client.db('customData').collection('subscriptions'),
    notifications: client.db('customData').collection('notifications'),
    incidentTranslations: client.db('translations').collection('incidents'),
    reportTranslations: client.db('translations').collection('reports'),
});

/** Incident numbers that were merged into another incident and only redirect now. */
export const getDuplicateIncidentIds = async (client: MongoClient): Promise<Set<number>> => {

    const ids = await db(client).duplicates.distinct('duplicate_incident_number');

    return new Set(ids.map(Number));
}

export const displayName = (user?: Record<string, any> | null) => {

    const name = [user?.first_name, user?.last_name].filter(Boolean).join(' ').trim();

    return name || null;
}

/** First and last names for the given accounts, keyed by `userId`. */
export const getUserNames = async (client: MongoClient, userIds: string[]): Promise<Map<string, { name: string | null, roles: string[] }>> => {

    const ids = [...new Set(userIds.filter(Boolean))];

    const users = ids.length
        ? await db(client).users.find({ userId: { $in: ids } }, { projection: { userId: 1, first_name: 1, last_name: 1, roles: 1 } }).toArray()
        : [];

    return new Map(users.map((user) => [user.userId as string, { name: displayName(user), roles: (user.roles as string[]) || [] }]));
}

export const isBlank = (value: unknown) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

export const isEmptyList = (value: unknown) => !Array.isArray(value) || value.length === 0;

/** Rejects a window whose end is before its start, or one longer than `maxDays`. */
export const checkWindow = (from: Date, to: Date, maxDays = 400) => {

    if (!(from instanceof Date) || !(to instanceof Date) || isNaN(from.getTime()) || isNaN(to.getTime())) {

        throw new Error('from and to must be valid dates');
    }

    if (to.getTime() <= from.getTime()) {

        throw new Error('to must be after from');
    }

    if (to.getTime() - from.getTime() > maxDays * 24 * 60 * 60 * 1000) {

        throw new Error(`The period can be at most ${maxDays} days`);
    }
}
