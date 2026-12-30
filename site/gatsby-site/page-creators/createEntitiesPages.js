const path = require('path');

const { computeEntities } = require('../src/utils/entities');

const createEntitiesPages = async (
  graphql,
  createPage,
  { createRedirect, localePrefixes } = {}
) => {
  const {
    data: { incidents, entities: entitiesData, responses, entityRelationships, entityDuplicates },
  } = await graphql(`
    {
      incidents: allMongodbAiidprodIncidents {
        nodes {
          incident_id
          title
          Alleged_deployer_of_AI_system
          Alleged_developer_of_AI_system
          Alleged_harmed_or_nearly_harmed_parties
          implicated_systems
          reports {
            report_number
          }
        }
      }
      entities: allMongodbAiidprodEntities {
        nodes {
          entity_id
          name
        }
      }
      responses: allMongodbAiidprodReports(filter: { tags: { in: ["response"] } }) {
        nodes {
          report_number
          title
        }
      }

      entityRelationships: allMongodbAiidprodEntityRelationships(
        filter: { pred: { eq: "related" } }
      ) {
        nodes {
          sub
          obj
          is_symmetric
          pred
        }
      }
      entityDuplicates: allMongodbAiidprodEntityDuplicates {
        nodes {
          duplicate_entity_id
          true_entity_id
        }
      }
    }
  `);

  const entities = computeEntities({
    incidents: incidents.nodes,
    entities: entitiesData.nodes,
    responses: responses.nodes,
    entityRelationships: entityRelationships.nodes,
  });

  for (const entity of entities) {
    const { id } = entity;

    const pagePath = `/entities/${id}`;

    const currentEntityRelationships =
      entityRelationships.nodes.filter(
        (rel) => (rel.sub === id || rel.obj === id) && rel.is_symmetric
      ) || [];

    createPage({
      path: pagePath,
      component: path.resolve('./src/templates/entity.js'),
      context: {
        id,
        name: entity.name,
        incidentsAsDeployer: entity.incidentsAsDeployer,
        incidentsAsDeveloper: entity.incidentsAsDeveloper,
        incidentsAsBoth: entity.incidentsAsBoth,
        incidentsHarmedBy: entity.incidentsHarmedBy,
        incidentsImplicatedSystems: entity.incidentsImplicatedSystems,
        relatedEntities: entity.relatedEntities,
        responses: entity.responses,
        entityRelationships: currentEntityRelationships,
        // The page query reads the names of only these entities: this one, those it shares an
        // incident with, and those it has a relationship with.
        entity_ids: [
          ...new Set([
            id,
            ...entity.relatedEntities,
            ...currentEntityRelationships.flatMap((rel) => [rel.sub, rel.obj]),
          ]),
        ],
      },
    });
  }

  // The list page computes the entities in the browser from its own query, which is much smaller
  // than the computed entities (SEE: src/templates/entities.js)
  createPage({
    path: '/entities',
    component: path.resolve('./src/templates/entities.js'),
  });

  // An entity's old address, from a merge or a rename (SEE: server/shared/entities.ts), redirects
  // to its current one. The page remains for links followed inside the site, which load it without
  // asking the server, and sends the browser on from there.
  for (const { duplicate_entity_id, true_entity_id } of entityDuplicates.nodes) {
    createPage({
      path: `/entities/${duplicate_entity_id}`,
      component: path.resolve('./src/templates/entity-duplicate.js'),
      context: { duplicate_entity_id, true_entity_id },
    });

    if (createRedirect) {
      for (const prefix of localePrefixes) {
        createRedirect({
          fromPath: `${prefix}/entities/${duplicate_entity_id}/`,
          toPath: `${prefix}/entities/${true_entity_id}/`,
          isPermanent: true,
          force: true,
        });
      }
    }
  }
};

module.exports = createEntitiesPages;
