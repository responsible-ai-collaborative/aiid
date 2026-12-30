import { gql } from '../../server/generated';

export const UPSERT_ENTITY = gql(`
  mutation UpsertEntity($filter: EntityFilterType!, $update: EntityInsertType!) {
    upsertOneEntity(filter: $filter, update: $update) {
      entity_id
      name
    }
  }
`);

export const FIND_ENTITIES = gql(`
  query FindEntities {
    entities {
      entity_id
      name
    }
  }
`);

export const FIND_ENTITY = gql(`
  query FindEntity($filter: EntityFilterType) {
    entity(filter: $filter) {
      entity_id
      name
      created_at
      date_modified
    }
  }
`);

export const UPDATE_ENTITY = gql(`
  mutation UpdateEntity($input: UpdateOneEntityInput!) {
    updateEntityAndRelationships(input: $input) {
      entity_id
    }
  }
`);

/** Deletes an entity and removes every reference to it. SEE: #4036 */
export const DELETE_ENTITY = gql(`
  mutation DeleteEntity($entityId: String!) {
    deleteEntity(entityId: $entityId) {
      entity_id
      incidents_updated
      submissions_updated
      relationships_deleted
      subscriptions_deleted
    }
  }
`);

export const RENAME_ENTITY = gql(`
  mutation RenameEntity($entityId: String!, $name: String!) {
    renameEntity(entityId: $entityId, name: $name) {
      entity_id
      previous_entity_id
      name
    }
  }
`);

export const ADD_ENTITY_TO_INCIDENTS = gql(`
  mutation AddEntityToIncidents(
    $entityId: String!
    $field: IncidentEntityField!
    $incidentIds: [Int!]!
  ) {
    addEntityToIncidents(entityId: $entityId, field: $field, incidentIds: $incidentIds) {
      added
      already
      missing
    }
  }
`);

export const ADD_ENTITY_TO_INCIDENTS_PREVIEW = gql(`
  query AddEntityToIncidentsPreview($filter: IncidentFilterType) {
    incidents(filter: $filter) {
      incident_id
      title
      AllegedDeployerOfAISystem {
        entity_id
      }
      AllegedDeveloperOfAISystem {
        entity_id
      }
      AllegedHarmedOrNearlyHarmedParties {
        entity_id
      }
      implicated_systems {
        entity_id
      }
    }
  }
`);

export const MERGE_ENTITIES = gql(`
  mutation MergeEntities($primaryId: String!, $secondaryId: String!, $keepEntity: Int!) {
    mergeEntities(primaryId: $primaryId, secondaryId: $secondaryId, keepEntity: $keepEntity){
      entity_id
      name
    }
  }
`);

export const SIMILAR_ENTITIES = gql(`
  query SimilarEntities($threshold: Int!, $offset: Int!, $limit: Int!) {
    similarEntities(threshold: $threshold, offset: $offset, limit: $limit) {
      pairs {
        entityId1
        entityName1
        entityId2
        entityName2
        similarity
      }
      hasMore
    }
  }
`);
