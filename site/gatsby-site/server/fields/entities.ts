import { GraphQLEnumType, GraphQLFieldConfigMap, GraphQLInputObjectType, GraphQLList, GraphQLNonNull, GraphQLObjectType, GraphQLString, GraphQLInt, GraphQLFloat, GraphQLBoolean } from "graphql";
import { allow } from "graphql-shield";
import { isRole } from "../rules";
import { generateMutationFields, generateQueryFields } from "../utils";
import { Context } from "../interfaces";
import { EntityType } from "../types/entity";
import { GraphQLDateTime, GraphQLJSONObject } from "graphql-scalars";
import { mergeEntities, deleteEntity, findSimilarEntities, SimilarEntityPair, renameEntity, INCIDENT_ENTITY_FIELDS } from "../shared/entities";
import { createNotificationsOnUpdatedIncident, logIncidentHistory } from "./common";
import { DBIncident } from "../interfaces";
import { Entity } from "../generated/graphql";

const SimilarEntityPairType = new GraphQLObjectType({
  name: 'SimilarEntityPair',
  fields: {
    entityId1: { type: new GraphQLNonNull(GraphQLString) },
    entityName1: { type: new GraphQLNonNull(GraphQLString) },
    entityId2: { type: new GraphQLNonNull(GraphQLString) },
    entityName2: { type: new GraphQLNonNull(GraphQLString) },
    similarity: { type: new GraphQLNonNull(GraphQLFloat) },
  },
});

const SimilarEntitiesResultType = new GraphQLObjectType({
  name: 'SimilarEntitiesResult',
  fields: {
    pairs: { type: new GraphQLNonNull(new GraphQLList(SimilarEntityPairType)) },
    hasMore: { type: new GraphQLNonNull(GraphQLBoolean) },
  },
});

export const queryFields: GraphQLFieldConfigMap<any, Context> = {
  ...generateQueryFields({ collectionName: 'entities', Type: EntityType }),
  similarEntities: {
    type: SimilarEntitiesResultType,
    args: {
      threshold: { type: new GraphQLNonNull(GraphQLInt) },
      offset: { type: GraphQLInt },
      limit: { type: GraphQLInt },
    },
    resolve: async (_source, { threshold, offset = 0, limit }, context) => {

      const cursor = context.client.db('aiidprod')
        .collection('entities')
        .find()
        .sort({ entity_id: 1 })
        .skip(offset);

      let docs: any[];
      let hasMore = false;

      if (limit != null) {

        const docsWithExtra = await cursor.limit(limit + 1).toArray();

        hasMore = docsWithExtra.length > limit;
        docs = docsWithExtra.slice(0, limit);
      }
      else {
      
        docs = await cursor.toArray();
      }

      const entitiesList: Entity[] = docs.map(doc => ({
        entity_id: doc.entity_id,
        name: doc.name,
        created_at: doc.created_at,
        date_modified: doc.date_modified,
      }));

      const pairs = findSimilarEntities(entitiesList, threshold);
      
      return { pairs, hasMore };
    }
  }
}

const UpdateOneEntityPayload = new GraphQLObjectType({
  name: 'UpdateOneEntityPayload',
  fields: {
    created_at: { type: GraphQLDateTime },
    date_modified: { type: GraphQLDateTime },
    entity_id: { type: new GraphQLNonNull(GraphQLString) },
    name: { type: new GraphQLNonNull(GraphQLString) },
    entity_relationships_to_add: { type: new GraphQLList(GraphQLString) },
    entity_relationships_to_remove: { type: new GraphQLList(GraphQLString) },
  },
});

const DeleteEntityPayload = new GraphQLObjectType({
  name: 'DeleteEntityPayload',
  fields: {
    entity_id: { type: new GraphQLNonNull(GraphQLString) },
    incidents_updated: { type: new GraphQLNonNull(GraphQLInt) },
    submissions_updated: { type: new GraphQLNonNull(GraphQLInt) },
    relationships_deleted: { type: new GraphQLNonNull(GraphQLInt) },
    subscriptions_deleted: { type: new GraphQLNonNull(GraphQLInt) },
  },
});

const UpdateOneEntityInput = new GraphQLInputObjectType({
  name: 'UpdateOneEntityInput',
  fields: {
    created_at: { type: GraphQLDateTime },
    date_modified: { type: GraphQLDateTime },
    entity_id: { type: new GraphQLNonNull(GraphQLString) },
    name: { type: new GraphQLNonNull(GraphQLString) },
    entity_relationships_to_add: { type: new GraphQLList(GraphQLJSONObject) },
    entity_relationships_to_remove: { type: new GraphQLList(GraphQLJSONObject) },
  },
});

const RenameEntityPayload = new GraphQLObjectType({
  name: 'RenameEntityPayload',
  fields: {
    entity_id: { type: new GraphQLNonNull(GraphQLString) },
    previous_entity_id: { type: new GraphQLNonNull(GraphQLString) },
    name: { type: new GraphQLNonNull(GraphQLString) },
  },
});

const IncidentEntityField = new GraphQLEnumType({
  name: 'IncidentEntityField',
  values: Object.fromEntries(Object.keys(INCIDENT_ENTITY_FIELDS).map((key) => [key, { value: key }])),
});

const AddEntityToIncidentsPayload = new GraphQLObjectType({
  name: 'AddEntityToIncidentsPayload',
  fields: {
    added: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
    already: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
    missing: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
  },
});

export const mutationFields: GraphQLFieldConfigMap<any, Context> = {

  /**
   * Renames an entity, moving it to the address its new name gives. SEE: renameEntity in
   * server/shared/entities.ts, #4067
   */
  renameEntity: {
    type: new GraphQLNonNull(RenameEntityPayload),
    args: {
      entityId: { type: new GraphQLNonNull(GraphQLString) },
      name: { type: new GraphQLNonNull(GraphQLString) },
    },
    resolve: async (_source, { entityId, name }, context) => renameEntity(entityId, name, context.client),
  },

  /**
   * Adds an entity to one entity field of many incidents at once, saving each changed incident
   * with history and notifications as the edit page does. SEE: #4093
   */
  addEntityToIncidents: {
    type: new GraphQLNonNull(AddEntityToIncidentsPayload),
    args: {
      entityId: { type: new GraphQLNonNull(GraphQLString) },
      field: { type: new GraphQLNonNull(IncidentEntityField) },
      incidentIds: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(GraphQLInt))) },
    },
    resolve: async (_source, { entityId, field, incidentIds }, context) => {

      const ids: number[] = [...new Set<number>(incidentIds)];

      if (ids.length > 1000) {
        throw new Error('Add an entity to at most 1,000 incidents at a time.');
      }

      const db = context.client.db('aiidprod');

      if (!(await db.collection('entities').findOne({ entity_id: entityId }))) {
        throw new Error(`Entity not found: ${entityId}`);
      }

      const dbField = INCIDENT_ENTITY_FIELDS[field];

      const incidents = db.collection<DBIncident>('incidents');

      const found = await incidents.find({ incident_id: { $in: ids } }).toArray();

      const byId = new Map(found.map((incident) => [incident.incident_id, incident]));

      const result = { added: [] as number[], already: [] as number[], missing: [] as number[] };

      for (const id of ids) {

        const initial = byId.get(id);

        if (!initial) {
          result.missing.push(id);
          continue;
        }

        if (((initial as any)[dbField] || []).includes(entityId)) {
          result.already.push(id);
          continue;
        }

        const update: Record<string, any> = { $addToSet: { [dbField]: entityId }, $set: { date_modified: new Date() } };

        if (context.user?.id) {
          update.$addToSet.editors = context.user.id;
        }

        const updated = await incidents.findOneAndUpdate({ incident_id: id }, update, { returnDocument: 'after' });

        if (updated) {

          await logIncidentHistory(updated, context);

          await createNotificationsOnUpdatedIncident(updated, initial, context);

          result.added.push(id);
        }
      }

      return result;
    },
  },

  ...generateMutationFields({ collectionName: 'entities', Type: EntityType, generateFields: ['updateOne', 'upsertOne'] }),

  updateEntityAndRelationships: {
    type: new GraphQLNonNull(UpdateOneEntityPayload),
    args: {
      input: { type: new GraphQLNonNull(UpdateOneEntityInput) },
    },

    resolve: async (_source, { input }, context) => {

      const entities = context.client.db('aiidprod').collection("entities");
      const entity_relationships = context.client.db('aiidprod').collection("entity_relationships");

      const target = await entities.findOne({ entity_id: input.entity_id });

      if (!target) {
        throw new Error('Entity not found');
      }

      const { _id: undefined, ...entity } = target;

      const updatedInput = {
        ...input,
      }
      delete updatedInput._id;
      delete updatedInput.entity_relationships_to_add
      delete updatedInput.entity_relationships_to_remove

      await entities.updateOne({ entity_id: input.entity_id }, { $set: { ...updatedInput } });

      const newRelationships = input.entity_relationships_to_add.map((entity_relationship: any) => ({
        sub: updatedInput.entity_id,
        obj: entity_relationship.id,
        is_symmetric: true,
        pred: 'related',
      }))

      if (newRelationships.length > 0) {
        await entity_relationships.insertMany(newRelationships);
      }

      const oldRelationships = input.entity_relationships_to_remove.map((entity_relationship: any) => ({
        sub: updatedInput.entity_id,
        obj: entity_relationship.id,
        is_symmetric: true,
        pred: 'related',
      }))

      if (oldRelationships.length > 0) {
        await entity_relationships.deleteMany({ $or: oldRelationships.map((entity_relationship: any) => ({ sub: entity_relationship.sub, obj: entity_relationship.obj })) });
      }

      return {
        ...input
      };
    }
  },
  /**
   * Deletes an entity and every reference to it. SEE: server/shared/entities.ts, #4036
   */
  deleteEntity: {
    type: new GraphQLNonNull(DeleteEntityPayload),
    args: {
      entityId: { type: new GraphQLNonNull(GraphQLString) },
    },
    resolve: async (_source, { entityId }, context) => deleteEntity(entityId, context.client),
  },

  mergeEntities: {
    type: new GraphQLNonNull(EntityType),
    args: {
      primaryId: { type: new GraphQLNonNull(GraphQLString) },
      secondaryId: { type: new GraphQLNonNull(GraphQLString) },
      keepEntity: { type: new GraphQLNonNull(GraphQLInt) },
    },
    resolve: async (_source, { primaryId, secondaryId, keepEntity }, context) => {

      await mergeEntities(primaryId, secondaryId, keepEntity, context.client);
      const mergedId = keepEntity === 1 ? primaryId : secondaryId;
      const merged = await context.client.db('aiidprod').collection('entities').findOne({ entity_id: mergedId });
      return merged;
    }
  }
}

export const permissions = {
  Query: {
    entity: allow,
    entities: allow,
    similarEntities: allow,
  },
  Mutation: {
    // Renaming an entity and rewiring its relationships is an editorial action on
    // shared taxonomy — the same class of change as mergeEntities below. It is only
    // reachable from /entities/edit, which is an editor page.
    updateEntityAndRelationships: isRole('incident_editor'),

    // `upsertOneEntity` stays open: the public submission form (SubmitForm.js) creates
    // entities by name for anonymous submitters.
    upsertOneEntity: allow,

    updateOneEntity: isRole('incident_editor'),
    mergeEntities: isRole('incident_editor'),
    renameEntity: isRole('incident_editor'),
    addEntityToIncidents: isRole('incident_editor'),

    // Removing a tag from the shared taxonomy is the same class of editorial
    // action as merging; the button lives on /entities/edit, an editor page.
    deleteEntity: isRole('incident_editor'),
  }
}
