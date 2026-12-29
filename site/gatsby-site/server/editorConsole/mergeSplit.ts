import { ObjectId } from "mongodb";
import _ from "lodash";
import { Context, DBIncident } from "../interfaces";
import { createNotificationsOnNewIncident, createNotificationsOnUpdatedIncident, hasRelevantUpdates, incidentEmbedding, logIncidentHistory } from "../fields/common";
import { db, ENTITY_FIELDS, getUserNames, isBlank } from "./common";

/**
 * Merging and splitting incidents, each recorded in `history.incident_operations` so it can be
 * undone while the incidents it touched are unchanged.
 *
 * A merge does on the server, in one request, what the "Remove Duplicate" tool on the incident
 * page does from the browser (SEE: src/components/cite/RemoveDuplicateModal.js): it records the
 * duplicate, adds the duplicate's reports to the incident it duplicates, and moves its
 * classifications and incident subscriptions. It can also add the duplicate's entities. The
 * duplicate incident itself stays in the database, as with that tool; its page becomes a notice
 * pointing to the other incident (SEE: page-creators/createDuplicatePages.js).
 *
 * A split moves some of an incident's reports to a new incident. The reports stay in any other
 * incidents they belong to.
 */

type EntityLists = Record<string, string[]>;

const entityLists = (incident: Record<string, any>): EntityLists =>
    Object.fromEntries(ENTITY_FIELDS.map((field) => [field, (incident[field] || []) as string[]]));

const sameNumbers = (a: number[] = [], b: number[] = []) => _.isEqual([...a].sort((x, y) => x - y), [...b].sort((x, y) => x - y));

const sameEntities = (a: EntityLists, b: EntityLists) => ENTITY_FIELDS.every((field) => _.isEqual([...(a[field] || [])].sort(), [...(b[field] || [])].sort()));

const embeddingFor = async (context: Context, report_numbers: number[]) => {

    const reports = await db(context.client).reports.find({ report_number: { $in: report_numbers } }).toArray();

    return incidentEmbedding(reports);
}

/** Saves an incident's new state with a fresh embedding and history entry. */
const saveIncident = async (context: Context, incident_id: number, $set: Record<string, unknown>) => {

    const incidents = db(context.client).incidents;

    const embedding = $set.reports ? await embeddingFor(context, $set.reports as number[]) : undefined;

    const update: Record<string, unknown> = { $set: { ...$set, date_modified: new Date() } };

    if (embedding) (update.$set as Record<string, unknown>).embedding = embedding;

    if (embedding === null) update.$unset = { embedding: '' };

    await incidents.updateOne({ incident_id }, update);

    const updated = (await incidents.findOne({ incident_id }))!;

    await logIncidentHistory(updated, context);

    return updated;
}

export const previewMerge = async (context: Context, args: { duplicate_incident_id: number, true_incident_id: number }) => {

    const collections = db(context.client);

    const { duplicate_incident_id, true_incident_id } = args;

    const [duplicate, target, duplicateRecords, classifications] = await Promise.all([
        collections.incidents.findOne({ incident_id: duplicate_incident_id }),
        collections.incidents.findOne({ incident_id: true_incident_id }),
        collections.duplicates.find({ $or: [{ duplicate_incident_number: { $in: [duplicate_incident_id, true_incident_id] } }, { true_incident_number: duplicate_incident_id }] }).toArray(),
        collections.classifications.find({ incidents: { $in: [duplicate_incident_id, true_incident_id] } }, { projection: { _id: 1, namespace: 1, incidents: 1 } }).toArray(),
    ]);

    const problems: string[] = [];

    if (duplicate_incident_id === true_incident_id) problems.push('same_incident');
    if (!duplicate) problems.push('duplicate_missing');
    if (!target) problems.push('target_missing');
    if (duplicateRecords.some((record) => record.duplicate_incident_number === duplicate_incident_id)) problems.push('already_duplicate');
    if (duplicateRecords.some((record) => record.duplicate_incident_number === true_incident_id)) problems.push('target_is_duplicate');

    const duplicateEntities = entityLists(duplicate || {});

    const targetEntities = entityLists(target || {});

    const entities_to_add = ENTITY_FIELDS
        .map((field) => ({ field, entity_ids: _.difference(duplicateEntities[field], targetEntities[field]) }))
        .filter(({ entity_ids }) => entity_ids.length);

    const targetNamespaces = new Set(classifications.filter((c) => (c.incidents || []).includes(true_incident_id)).map((c) => c.namespace));

    const duplicateClassifications = classifications.filter((c) => (c.incidents || []).includes(duplicate_incident_id) && !(c.incidents || []).includes(true_incident_id));

    const subscriptions = await collections.subscriptions.find({ type: 'incident', incident_id: { $in: [duplicate_incident_id, true_incident_id] } }, { projection: { _id: 1, userId: 1, incident_id: 1 } }).toArray();

    const targetSubscribers = new Set(subscriptions.filter((s) => s.incident_id === true_incident_id).map((s) => String(s.userId)));

    const subscriptionsToMove = subscriptions.filter((s) => s.incident_id === duplicate_incident_id && !targetSubscribers.has(String(s.userId)));

    return {
        duplicate: duplicate ? { incident_id: duplicate_incident_id, title: duplicate.title, date: duplicate.date, report_numbers: duplicate.reports || [] } : null,
        target: target ? { incident_id: true_incident_id, title: target.title, date: target.date, report_numbers: target.reports || [] } : null,
        reports_to_add: _.difference(duplicate?.reports || [], target?.reports || []),
        entities_to_add,
        classifications_to_move: duplicateClassifications.filter((c) => !targetNamespaces.has(c.namespace)).map((c) => c.namespace as string),
        classifications_kept: duplicateClassifications.filter((c) => targetNamespaces.has(c.namespace)).map((c) => c.namespace as string),
        subscriptions_to_move: subscriptionsToMove.length,
        redirects_to_update: duplicateRecords.filter((record) => record.true_incident_number === duplicate_incident_id).length,
        problems,
        // Used by the merge itself
        _classifications: duplicateClassifications.filter((c) => !targetNamespaces.has(c.namespace)),
        _subscriptions: subscriptionsToMove,
        _redirects: duplicateRecords.filter((record) => record.true_incident_number === duplicate_incident_id),
        _target: target,
        _duplicate: duplicate,
    };
}

export const mergeIncidents = async (context: Context, args: { duplicate_incident_id: number, true_incident_id: number, combine_entities?: boolean | null }) => {

    const preview = await previewMerge(context, args);

    if (preview.problems.length) {

        throw new Error(`Cannot merge: ${preview.problems.join(', ')}`);
    }

    const collections = db(context.client);

    const { duplicate_incident_id, true_incident_id } = args;

    const target = preview._target!;

    const duplicate = preview._duplicate!;

    const combine = args.combine_entities !== false;

    const before = { reports: target.reports || [], entities: entityLists(target), editors: target.editors || [] };

    const after = {
        reports: _.union(before.reports, duplicate.reports || []),
        entities: combine
            ? Object.fromEntries(ENTITY_FIELDS.map((field) => [field, _.union(before.entities[field], entityLists(duplicate)[field])]))
            : before.entities,
    };

    const operation = {
        type: 'merge',
        status: 'started',
        incident_id: true_incident_id,
        other_incident_id: duplicate_incident_id,
        report_numbers: preview.reports_to_add,
        created_by: context.user?.id ?? null,
        created_at: new Date(),
        before,
        after,
        classifications: preview._classifications.map((c) => ({ _id: c._id, incidents: c.incidents })),
        subscriptions: preview._subscriptions.map((s) => s._id),
        redirects: preview._redirects.map((record) => record._id),
    };

    const { insertedId } = await collections.incidentOperations.insertOne(operation);

    const updated = await saveIncident(context, true_incident_id, {
        reports: after.reports,
        ...after.entities,
        editors: _.union(before.editors, context.user?.id ? [context.user.id] : []),
    });

    if (hasRelevantUpdates(target, updated)) {

        await createNotificationsOnUpdatedIncident(updated, target, context);
    }

    for (const classification of preview._classifications) {

        await collections.classifications.updateOne(
            { _id: classification._id },
            { $set: { incidents: _.union(((classification.incidents || []) as number[]).filter((id) => id !== duplicate_incident_id), [true_incident_id]) } }
        );
    }

    if (operation.subscriptions.length) {

        await collections.subscriptions.updateMany({ _id: { $in: operation.subscriptions } }, { $set: { incident_id: true_incident_id } });
    }

    if (operation.redirects.length) {

        await collections.duplicates.updateMany({ _id: { $in: operation.redirects } }, { $set: { true_incident_number: true_incident_id } });
    }

    const { insertedId: duplicateRecordId } = await collections.duplicates.insertOne({
        duplicate_incident_number: duplicate_incident_id,
        true_incident_number: true_incident_id,
    });

    await collections.incidentOperations.updateOne({ _id: insertedId }, { $set: { status: 'done', duplicate_record_id: duplicateRecordId, 'after.editors': updated.editors } });

    return { ok: true, message: null, operation_id: insertedId.toHexString(), incident_id: true_incident_id };
}

export const splitIncident = async (context: Context, args: { incident_id: number, report_numbers: number[], title: string, description?: string | null, date?: string | null }) => {

    const collections = db(context.client);

    const original = await collections.incidents.findOne({ incident_id: args.incident_id });

    if (!original) throw new Error(`Incident ${args.incident_id} not found`);

    const moving = [...new Set(args.report_numbers)];

    const remaining = (original.reports || []).filter((number) => !moving.includes(number));

    if (!moving.length) throw new Error('Choose at least one report to move');

    if (moving.some((number) => !(original.reports || []).includes(number))) throw new Error(`Only reports of incident ${args.incident_id} can be moved`);

    if (!remaining.length) throw new Error('At least one report must stay in the incident');

    if (isBlank(args.title)) throw new Error('The new incident needs a title');

    const duplicateRecord = await collections.duplicates.findOne({ duplicate_incident_number: args.incident_id });

    if (duplicateRecord) throw new Error(`Incident ${args.incident_id} is a duplicate and cannot be split`);

    let date = args.date?.trim();

    if (!date) {

        const reports = await collections.reports.find({ report_number: { $in: moving } }, { projection: { date_published: 1 } }).toArray();

        const times = reports.map((report) => new Date(report.date_published).getTime()).filter(Number.isFinite);

        date = times.length ? new Date(Math.min(...times)).toISOString().slice(0, 10) : (original.date as string);
    }

    // Past both the highest incident and the highest duplicate number: a duplicate record
    // redirects its number's page, so a new incident must not take one.
    const [last, lastDuplicate] = await Promise.all([
        collections.incidents.find({}, { projection: { incident_id: 1 } }).sort({ incident_id: -1 }).limit(1).next(),
        collections.duplicates.find({}, { projection: { duplicate_incident_number: 1 } }).sort({ duplicate_incident_number: -1 }).limit(1).next(),
    ]);

    const new_incident_id = Math.max(last?.incident_id ?? 0, lastDuplicate?.duplicate_incident_number ?? 0) + 1;

    const operation = {
        type: 'split',
        status: 'started',
        incident_id: args.incident_id,
        other_incident_id: new_incident_id,
        report_numbers: moving,
        created_by: context.user?.id ?? null,
        created_at: new Date(),
        before: { reports: original.reports || [] },
        after: { reports: remaining, new_reports: moving },
    };

    const { insertedId } = await collections.incidentOperations.insertOne(operation);

    const now = new Date();

    const embedding = await embeddingFor(context, moving);

    const newIncident: DBIncident = {
        incident_id: new_incident_id,
        title: args.title.trim(),
        description: args.description?.trim() ?? '',
        date,
        reports: moving,
        editors: context.user?.id ? [context.user.id] : [],
        ...(entityLists(original) as Record<typeof ENTITY_FIELDS[number], string[]>),
        nlp_similar_incidents: [],
        editor_similar_incidents: [],
        editor_dissimilar_incidents: [],
        flagged_dissimilar_incidents: [],
        editor_notes: `Split from incident ${args.incident_id}`,
        created_at: now,
        date_modified: now,
        ...(embedding ? { embedding } : {}),
    };

    await collections.incidents.insertOne({ ...newIncident });

    await logIncidentHistory(newIncident, context);

    await createNotificationsOnNewIncident(newIncident, context);

    await saveIncident(context, args.incident_id, { reports: remaining });

    await collections.incidentOperations.updateOne({ _id: insertedId }, { $set: { status: 'done' } });

    return { ok: true, message: null, operation_id: insertedId.toHexString(), incident_id: new_incident_id };
}

/** Why an operation can't be undone any more, or null when it can. */
const undoBlocker = async (context: Context, operation: Record<string, any>) => {

    if (operation.status !== 'done') return operation.status === 'undone' ? 'already_undone' : 'incomplete';

    const collections = db(context.client);

    if (operation.type === 'merge') {

        const target = await collections.incidents.findOne({ incident_id: operation.incident_id });

        if (!target || !sameNumbers(target.reports, operation.after.reports) || !sameEntities(entityLists(target), operation.after.entities)) return 'changed_since';

        return null;
    }

    const [original, created] = await Promise.all([
        collections.incidents.findOne({ incident_id: operation.incident_id }),
        collections.incidents.findOne({ incident_id: operation.other_incident_id }),
    ]);

    if (!original || !created || !sameNumbers(original.reports, operation.after.reports) || !sameNumbers(created.reports, operation.after.new_reports)) return 'changed_since';

    return null;
}

export const listIncidentOperations = async (context: Context, args: { limit?: number | null }) => {

    const operations = await db(context.client).incidentOperations
        .find({})
        .sort({ _id: -1 })
        .limit(Math.min(100, Math.max(1, args.limit ?? 20)))
        .toArray();

    const names = await getUserNames(context.client, operations.flatMap((operation) => [operation.created_by, operation.undone_by]).filter(Boolean));

    const results = [];

    for (const operation of operations) {

        results.push({
            operation_id: operation._id.toHexString(),
            type: operation.type,
            status: operation.status,
            incident_id: operation.incident_id,
            other_incident_id: operation.other_incident_id,
            report_numbers: operation.report_numbers || [],
            created_by: operation.created_by,
            created_by_name: names.get(operation.created_by)?.name ?? null,
            created_at: operation.created_at,
            undone_at: operation.undone_at ?? null,
            undo_blocked_by: await undoBlocker(context, operation),
        });
    }

    return results;
}

export const undoIncidentOperation = async (context: Context, args: { operation_id: string }) => {

    const collections = db(context.client);

    const _id = new ObjectId(args.operation_id);

    const operation = await collections.incidentOperations.findOne({ _id });

    if (!operation) throw new Error('Operation not found');

    const blocker = await undoBlocker(context, operation);

    if (blocker) throw new Error(`Cannot undo: ${blocker}`);

    if (operation.type === 'merge') {

        await saveIncident(context, operation.incident_id, {
            reports: operation.before.reports,
            ...operation.before.entities,
            editors: operation.before.editors,
        });

        for (const classification of operation.classifications || []) {

            await collections.classifications.updateOne({ _id: classification._id }, { $set: { incidents: classification.incidents } });
        }

        if (operation.subscriptions?.length) {

            await collections.subscriptions.updateMany({ _id: { $in: operation.subscriptions } }, { $set: { incident_id: operation.other_incident_id } });
        }

        if (operation.redirects?.length) {

            await collections.duplicates.updateMany({ _id: { $in: operation.redirects } }, { $set: { true_incident_number: operation.other_incident_id } });
        }

        await collections.duplicates.deleteOne({ _id: operation.duplicate_record_id });
    }
    else {

        await saveIncident(context, operation.incident_id, { reports: operation.before.reports });

        await collections.incidents.deleteOne({ incident_id: operation.other_incident_id });

        // Notifications about the new incident that haven't gone out yet, and anything else
        // attached to it in the meantime.
        await collections.notifications.deleteMany({ incident_id: operation.other_incident_id, processed: false });

        await collections.subscriptions.deleteMany({ type: 'incident', incident_id: operation.other_incident_id });

        await collections.incidentTranslations.deleteMany({ incident_id: operation.other_incident_id });
    }

    await collections.incidentOperations.updateOne({ _id }, { $set: { status: 'undone', undone_at: new Date(), undone_by: context.user?.id ?? null } });

    return { ok: true, message: null, operation_id: args.operation_id, incident_id: operation.incident_id };
}
