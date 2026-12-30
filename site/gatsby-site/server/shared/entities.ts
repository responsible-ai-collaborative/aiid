import { Db, Collection, MongoClient } from 'mongodb';
import * as natural from 'natural';
import slugify from 'slugify';
import { Entity } from '../generated/graphql';

type FieldType = 'string' | 'array';
type FieldUpdateConfig = {
    dbField: string;
    fieldType: FieldType;
};
type ReferenceUpdateConfig = {
    name: string;
    fields: FieldUpdateConfig[];
};

async function verifyEntitiesExist(
    entitiesCollection: Collection,
    primaryId: string,
    secondaryId: string
): Promise<void> {
    const [primaryEntityCount, secondaryEntityCount] = await Promise.all([
        entitiesCollection.countDocuments({ entity_id: primaryId }),
        entitiesCollection.countDocuments({ entity_id: secondaryId })
    ]);
    if (primaryEntityCount === 0) {
        throw new Error(`Primary entity with ID ${primaryId} not found.`);
    }
    if (secondaryEntityCount === 0) {
        throw new Error(`Secondary entity with ID ${secondaryId} not found.`);
    }
}

/**
 * Generate a consistent key for a relationship by sorting the two entity IDs.
 */
function generateRelKey(id1: string, id2: string): string {
    return [id1, id2].sort().join(':');
}


async function mergeEntityRelationships(
    relationshipsCollection: Collection,
    primaryId: string,
    secondaryId: string,
): Promise<void> {

    const secondaryRels = await relationshipsCollection.find({ $or: [{ sub: secondaryId }, { obj: secondaryId }] }).toArray();
    const potentialNewRelsMap = new Map<string, any>();

    for (const r of secondaryRels) {

        const sub = r.sub === secondaryId ? primaryId : r.sub;
        const obj = r.obj === secondaryId ? primaryId : r.obj;

        if (sub === obj) continue;

        const key = generateRelKey(sub, obj);

        if (!potentialNewRelsMap.has(key)) {
            potentialNewRelsMap.set(key, { sub, obj, is_symmetric: r.is_symmetric, pred: r.pred });
        }
    }

    const existingPrimaryRels = await relationshipsCollection.find({ $or: [{ sub: primaryId }, { obj: primaryId }] }).toArray();
    const existingKeys = new Set<string>();

    existingPrimaryRels.forEach(r => {
        const key = generateRelKey(r.sub, r.obj);
        existingKeys.add(key);
    });

    const newRelsToInsert = Array.from(potentialNewRelsMap.values()).filter(r => {
        const key = generateRelKey(r.sub, r.obj);
        return !existingKeys.has(key);
    });

    await relationshipsCollection.deleteMany({ $or: [{ sub: secondaryId }, { obj: secondaryId }] });
    
    if (newRelsToInsert.length > 0) {
        await relationshipsCollection.insertMany(newRelsToInsert, { ordered: false });
    }
}

async function updateReferences(
    db: Db,
    primaryId: string,
    secondaryId: string,
    collectionConfig: ReferenceUpdateConfig
): Promise<void> {
    const collection = db.collection(collectionConfig.name);
    const bulkOps: any[] = [];

    for (const fieldInfo of collectionConfig.fields) {
        const { dbField, fieldType } = fieldInfo;

        const cursor = collection.find({ [dbField]: secondaryId });

        for await (const doc of cursor) {
            if (fieldType === 'string') {
                if (doc[dbField] === secondaryId) {
                    bulkOps.push({
                        updateOne: {
                            filter: { _id: doc._id },
                            update: { $set: { [dbField]: primaryId } }
                        }
                    });
                }
            } else if (fieldType === 'array') {

                const currentArray: string[] = doc[dbField];

                const filteredArray = currentArray.filter(id => id !== secondaryId);

                const updatedArray = filteredArray.includes(primaryId) ? filteredArray : [...filteredArray, primaryId];

                if (JSON.stringify(currentArray) !== JSON.stringify(updatedArray)) {
                    bulkOps.push({
                        updateOne: {
                            filter: { _id: doc._id },
                            update: { $set: { [dbField]: updatedArray } }
                        }
                    });
                }
            }
        }
    }

    if (bulkOps.length > 0) {
        await collection.bulkWrite(bulkOps, { ordered: false });
    }
}

/**
 * Moves the subscriptions to an entity, and its notifications not yet sent, to another entity.
 * Both live in `customData`. A user who already follows `toId` keeps one subscription.
 */
async function moveFollowers(client: MongoClient, toId: string, fromId: string): Promise<void> {

    const subscriptions = client.db('customData').collection('subscriptions');

    const following = new Set((await subscriptions.find({ type: 'entity', entityId: toId }, { projection: { userId: 1 } }).toArray()).map((s) => s.userId));

    if (following.size > 0) {
        await subscriptions.deleteMany({ type: 'entity', entityId: fromId, userId: { $in: [...following] } });
    }

    await subscriptions.updateMany({ type: 'entity', entityId: fromId }, { $set: { entityId: toId } });

    await client.db('customData').collection('notifications')
        .updateMany({ type: 'entity', entity_id: fromId, processed: false }, { $set: { entity_id: toId } });
}

export async function mergeEntities(
    entityId1: string,
    entityId2: string,
    keepEntity: 1 | 2,
    client: MongoClient
) {

    if (entityId1 === entityId2) {
        throw new Error('Cannot merge an entity with itself.');
    }

    if (keepEntity !== 1 && keepEntity !== 2) {
        throw new Error(`Invalid keepEntity value: ${keepEntity} for entityId1: ${entityId1} and entityId2: ${entityId2}.`);
    }

    const primaryIdToKeep = keepEntity === 1 ? entityId1 : entityId2;
    const secondaryIdToDelete = keepEntity === 1 ? entityId2 : entityId1;

    const db: Db = client.db('aiidprod');
    const entitiesCollection: Collection = db.collection('entities');
    const relationshipsCollection: Collection = db.collection('entity_relationships');

    await verifyEntitiesExist(entitiesCollection, primaryIdToKeep, secondaryIdToDelete);

    await mergeEntityRelationships(relationshipsCollection, primaryIdToKeep, secondaryIdToDelete);

    const references: ReferenceUpdateConfig[] = [
        {
            name: 'incidents', fields: [
                { dbField: 'Alleged deployer of AI system', fieldType: 'array' },
                { dbField: 'Alleged developer of AI system', fieldType: 'array' },
                { dbField: 'Alleged harmed or nearly harmed parties', fieldType: 'array' },
                { dbField: 'implicated_systems', fieldType: 'array' },
            ]
        },
        {
            name: 'submissions', fields: [
                { dbField: 'developers', fieldType: 'array' },
                { dbField: 'deployers', fieldType: 'array' },
                { dbField: 'harmed_parties', fieldType: 'array' },
                { dbField: 'implicated_systems', fieldType: 'array' },
            ]
        },
    ];

    for (const ref of references) {
        await updateReferences(db, primaryIdToKeep, secondaryIdToDelete, ref);
    }

    await moveFollowers(client, primaryIdToKeep, secondaryIdToDelete);

    await db.collection('entity_duplicates').insertOne({
        duplicate_entity_id: secondaryIdToDelete,
        true_entity_id: primaryIdToKeep
    });

    await entitiesCollection.deleteOne({ entity_id: secondaryIdToDelete });
}

/** The address (`entity_id`) an entity name gets, as `getEntityId` in src/utils/entities.js. */
export const entityIdFor = (name: string) => slugify(name, { lower: true });

/**
 * Renames an entity. When the new name gives a different address, the entity moves there: every
 * reference moves with it, as in a merge, and the old address becomes a duplicate that the next
 * build turns into a page linking to the new one. SEE: #4067
 *
 * Refuses an address another entity holds, or that is the old address of another entity: those
 * are merges, not renames. Renaming back to an old address of the same entity is allowed.
 */
export async function renameEntity(entityId: string, name: string, client: MongoClient): Promise<{ entity_id: string, previous_entity_id: string, name: string }> {

    const db: Db = client.db('aiidprod');
    const entities: Collection = db.collection('entities');
    const duplicates: Collection = db.collection('entity_duplicates');

    const trimmed = name.trim();

    const newId = entityIdFor(trimmed);

    if (!trimmed || !newId) {
        throw new Error('An entity needs a name.');
    }

    const entity = await entities.findOne({ entity_id: entityId });

    if (!entity) {
        throw new Error(`Entity not found: ${entityId}`);
    }

    const date_modified = new Date();

    if (newId === entityId) {

        await entities.updateOne({ entity_id: entityId }, { $set: { name: trimmed, date_modified } });

        return { entity_id: entityId, previous_entity_id: entityId, name: trimmed };
    }

    const holder = await entities.findOne({ entity_id: newId });

    if (holder) {
        throw new Error(`The address /entities/${newId} belongs to "${holder.name}". Merge the two entities instead.`);
    }

    const alias = await duplicates.findOne({ duplicate_entity_id: newId });

    if (alias && alias.true_entity_id !== entityId) {
        throw new Error(`The address /entities/${newId} is an old address of /entities/${alias.true_entity_id}. Merge the two entities instead.`);
    }

    // Renaming back to an earlier name: the old address stops being a duplicate.
    await duplicates.deleteMany({ duplicate_entity_id: newId });

    const { _id, ...fields } = entity;

    await entities.insertOne({ ...fields, entity_id: newId, name: trimmed, date_modified });

    await mergeEntities(newId, entityId, 1, client);

    // Addresses that already pointed to the old one point to the new one.
    await duplicates.updateMany({ true_entity_id: entityId }, { $set: { true_entity_id: newId } });

    return { entity_id: newId, previous_entity_id: entityId, name: trimmed };
}

/** The incident fields an entity can be added to, by the names the API uses for them. */
export const INCIDENT_ENTITY_FIELDS: Record<string, string> = {
    deployer: 'Alleged deployer of AI system',
    developer: 'Alleged developer of AI system',
    harmed: 'Alleged harmed or nearly harmed parties',
    implicated_system: 'implicated_systems',
};

export interface DeleteEntitySummary {
    entity_id: string;
    incidents_updated: number;
    submissions_updated: number;
    relationships_deleted: number;
    subscriptions_deleted: number;
}

/**
 * Deletes an entity outright and removes every reference to it. SEE: #4036
 *
 * Merging (above) is for a duplicate that should become another entity; deleting
 * is for a tag that should not exist at all — a mistaken or meaningless entity.
 * The same places `mergeEntities` rewrites are cleared here instead: the
 * incidents' and submissions' entity arrays lose the id, its relationships and
 * the subscriptions to it are removed, and duplicate records pointing at it are
 * dropped so no mapping is left dangling. Nothing is written to
 * `entity_duplicates`: there is no surviving entity to map to.
 */
export async function deleteEntity(entityId: string, client: MongoClient): Promise<DeleteEntitySummary> {

    const db: Db = client.db('aiidprod');
    const entitiesCollection: Collection = db.collection('entities');

    const entity = await entitiesCollection.findOne({ entity_id: entityId });

    if (!entity) {
        throw new Error(`Entity not found: ${entityId}`);
    }

    const arrayReferences: { name: string, fields: string[] }[] = [
        {
            name: 'incidents',
            fields: [
                'Alleged deployer of AI system',
                'Alleged developer of AI system',
                'Alleged harmed or nearly harmed parties',
                'implicated_systems',
            ],
        },
        {
            name: 'submissions',
            fields: ['developers', 'deployers', 'harmed_parties', 'implicated_systems'],
        },
    ];

    const updated: Record<string, number> = {};

    for (const { name, fields } of arrayReferences) {

        // Counted per document, not per field: one incident naming the entity as
        // both developer and deployer is one incident updated.
        const touched = await db.collection(name)
            .find({ $or: fields.map((field) => ({ [field]: entityId })) }, { projection: { _id: 1 } })
            .toArray();

        for (const field of fields) {
            await db.collection(name).updateMany({ [field]: entityId }, { $pull: { [field]: entityId } } as any);
        }

        updated[name] = touched.length;
    }

    const relationships = await db.collection('entity_relationships')
        .deleteMany({ $or: [{ sub: entityId }, { obj: entityId }] });

    const subscriptions = await client.db('customData').collection('subscriptions')
        .deleteMany({ type: 'entity', entityId });

    await db.collection('entity_duplicates')
        .deleteMany({ $or: [{ duplicate_entity_id: entityId }, { true_entity_id: entityId }] });

    await entitiesCollection.deleteOne({ entity_id: entityId });

    return {
        entity_id: entityId,
        incidents_updated: updated.incidents ?? 0,
        submissions_updated: updated.submissions ?? 0,
        relationships_deleted: relationships.deletedCount ?? 0,
        subscriptions_deleted: subscriptions.deletedCount ?? 0,
    };
}

export interface SimilarEntityPair {
  entityId1: string;
  entityName1: string;
  entityId2: string;
  entityName2: string;
  similarity: number;
}

export function findSimilarEntities(
    entities: Entity[],
    thresholdPercent: number
): SimilarEntityPair[] {
    const thresholdValue = thresholdPercent / 100;
    const rawPairs: { e1: Entity; e2: Entity; sim: number }[] = [];

    for (let i = 0; i < entities.length; i++) {
        for (let j = i + 1; j < entities.length; j++) {
            const simFraction = natural.DiceCoefficient(entities[i].name, entities[j].name);
            if (simFraction >= thresholdValue) {
                rawPairs.push({ e1: entities[i], e2: entities[j], sim: simFraction });
            }
        }
    }

    rawPairs.sort((a, b) => b.sim - a.sim);

    return rawPairs.map(p => ({
        entityId1: p.e1.entity_id,
        entityName1: p.e1.name,
        entityId2: p.e2.entity_id,
        entityName2: p.e2.name,
        similarity: p.sim * 100,
    }));
}
