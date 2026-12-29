const { default: slugify } = require('slugify');

const isArray = require('lodash/isArray');

const getEntityId = (name) => {
  return slugify(name, { lower: true });
};

module.exports.getEntityId = getEntityId;

const incidentEntityFields = [
  'Alleged_deployer_of_AI_system',
  'Alleged_developer_of_AI_system',
  'Alleged_harmed_or_nearly_harmed_parties',
  'implicated_systems',
];

/** The ids of the entities an incident names, each once. */
module.exports.incidentEntityIds = (incident) => [
  ...new Set(incidentEntityFields.flatMap((field) => incident[field] || [])),
];

module.exports.computeEntities = ({ incidents, entities, responses }) => {
  // Runs at build time and, for /entities, in the browser (SEE: src/templates/entities.js), so it
  // avoids scanning every incident for every entity.
  const entitiesHash = {};

  const names = new Map();

  // `entities` and an incident's `reports` can be missing while a page loads its data
  for (const entity of entities || []) {
    if (!names.has(entity.entity_id)) names.set(entity.entity_id, entity.name);
  }

  const getName = (id) => (names.has(id) ? names.get(id) : id);

  const entityFields = [
    {
      property: 'Alleged_deployer_of_AI_system',
      key: 'incidentsAsDeployer',
    },
    {
      property: 'Alleged_developer_of_AI_system',
      key: 'incidentsAsDeveloper',
    },
    {
      property: 'Alleged_harmed_or_nearly_harmed_parties',
      key: 'incidentsHarmedBy',
    },
    {
      property: 'implicated_systems',
      key: 'incidentsImplicatedSystems',
    },
  ];

  const harmingProperties = ['Alleged_deployer_of_AI_system', 'Alleged_developer_of_AI_system'];

  const harmedProperties = ['Alleged_harmed_or_nearly_harmed_parties'];

  const otherProperties = ['implicated_systems'];

  for (const incident of incidents) {
    const { incident_id, reports } = incident;

    const reportNumbers = new Set((reports || []).map((report) => report.report_number));

    const incidentResponses = responses.filter((response) =>
      reportNumbers.has(response.report_number)
    );

    for (const field of entityFields) {
      const ids = incident[field.property];

      if (!ids) continue;
      for (const id of ids) {
        const name = getName(id);

        if (!entitiesHash[id]) {
          entitiesHash[id] = {
            id,
            name,
            incidentsAsDeveloper: [],
            incidentsAsDeployer: [],
            incidentsAsBoth: [],
            relatedEntities: [],
            incidentsHarmedBy: [],
            harmedEntities: [],
            responses: [],
            incidentsImplicatedSystems: [],
          };
        }

        if (harmingProperties.some((f) => f == field.property)) {
          const isBoth = harmingProperties.every((property) =>
            incident[property].some((entityId) => entityId === id)
          );

          if (isBoth) {
            if (!entitiesHash[id].incidentsAsBoth.includes(incident_id)) {
              entitiesHash[id].incidentsAsBoth.push(incident_id);
            }
          } else {
            if (!entitiesHash[id][field.key].some((i) => i.incident_id == incident_id)) {
              entitiesHash[id][field.key].push(incident_id);
            }
          }
        }

        if (harmedProperties.some((f) => f === field.property)) {
          if (!entitiesHash[id][field.key].some((i) => i.incident_id == incident_id)) {
            entitiesHash[id][field.key].push(incident_id);
          }
        }

        if (otherProperties.some((f) => f === field.property)) {
          if (!entitiesHash[id][field.key].some((i) => i.incident_id == incident_id)) {
            entitiesHash[id][field.key].push(incident_id);
          }
        }

        for (const incidentResponse of incidentResponses) {
          if (
            !entitiesHash[id].responses.some(
              (r) => r.report_number == incidentResponse.report_number
            )
          ) {
            entitiesHash[id].responses.push({ ...incidentResponse, incident_id });
          }
        }
      }
    }
  }

  const entityProperties = entityFields.map((field) => field.property);

  const incidentsOf = incidentsByEntity(incidents, entityProperties);

  for (const id in entitiesHash) {
    const entity = entitiesHash[id];

    // Every entity of the incidents this one is in
    entity.relatedEntities = entityIdsIn(incidentsOf.get(id) || [], entityProperties, id);

    // The harmed parties of the incidents this one is in as deployer, developer or system
    const harming = new Set([
      ...entity.incidentsAsBoth,
      ...entity.incidentsAsDeployer,
      ...entity.incidentsAsDeveloper,
      ...entity.incidentsImplicatedSystems,
    ]);

    entity.harmedEntities = entityIdsIn(
      (incidentsOf.get(id) || []).filter((incident) => harming.has(incident.incident_id)),
      harmedProperties,
      id
    );
  }

  return Object.values(entitiesHash);
};

// Helpers for computeEntities

// Each entity's incidents, in the order of `incidents`
const incidentsByEntity = (incidents, properties) => {
  const byEntity = new Map();

  for (const incident of incidents) {
    for (const property of properties) {
      for (const id of incident[property] || []) {
        if (!byEntity.has(id)) byEntity.set(id, []);

        const entityIncidents = byEntity.get(id);

        if (entityIncidents[entityIncidents.length - 1] !== incident)
          entityIncidents.push(incident);
      }
    }
  }

  return byEntity;
};

// The ids in `properties` of `incidents`, in order, without duplicates or `id`
const entityIdsIn = (incidents, properties, id) => {
  const ids = new Set();

  for (const incident of incidents) {
    for (const property of properties) {
      for (const otherId of incident[property] || []) {
        if (otherId !== id) ids.add(otherId);
      }
    }
  }

  return [...ids];
};

module.exports.makeIncidentsHash = (incidents) =>
  incidents.reduce((hash, incident) => {
    hash[incident.incident_id] = incident;
    return hash;
  }, {});

module.exports.makeEntitiesHash = (entities, entityRelationships = []) =>
  entities.reduce((hash, entity) => {
    entity.entityRelationships =
      entityRelationships?.filter(
        (relationship) => relationship.sub === entity.id || relationship.obj === entity.id
      ) || [];
    hash[entity.id] = entity;
    return hash;
  }, {});

// Save new Entities into "entities" collection
module.exports.processEntities = async (allEntities, entitiesNames, createEntityMutation) => {
  entitiesNames = entitiesNames
    ? !isArray(entitiesNames)
      ? entitiesNames
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s !== null && s !== undefined && s !== '')
      : entitiesNames.filter((s) => s !== null && s !== undefined && s !== '')
    : [];

  const entityIds = [];

  for (const entityName of entitiesNames) {
    const entityId = getEntityId(entityName.customOption ? entityName.label : entityName);

    // Names that differ only in case or punctuation share an id. SEE: getEntityId
    if (entityIds.includes(entityId)) {
      continue;
    }

    entityIds.push(entityId);

    if (!allEntities.find((entity) => entity.entity_id === entityId)) {
      await createEntityMutation({
        variables: {
          filter: {
            entity_id: { EQ: entityId },
          },
          update: {
            entity_id: entityId,
            name: entityName.customOption ? entityName.label : entityName,
          },
        },
      });
    }
  }

  return { link: entityIds };
};

module.exports.RESPONSE_TAG = 'response';
