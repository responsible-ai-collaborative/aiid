import { expect } from '@playwright/test';
import { computeEntities } from '../../../src/utils/entities';
import { test } from '../../utils';

// Expected values are what computeEntities returned before it was made faster
const incident = (
  incident_id: number,
  deployers: string[],
  developers: string[],
  harmed: string[],
  systems: string[],
  reports: number[]
) => ({
  incident_id,
  Alleged_deployer_of_AI_system: deployers,
  Alleged_developer_of_AI_system: developers,
  Alleged_harmed_or_nearly_harmed_parties: harmed,
  implicated_systems: systems,
  reports: reports.map((report_number) => ({ report_number })),
});

const input = {
  incidents: [
    incident(1, ['acme', 'globex'], ['acme'], ['drivers'], ['autopilot'], [10, 11]),
    incident(2, ['globex'], ['acme'], ['pedestrians', 'drivers'], [], [12]),
    incident(3, ['initech'], ['initech'], ['acme'], ['autopilot'], [13]),
  ],
  entities: [
    { entity_id: 'acme', name: 'Acme' },
    { entity_id: 'globex', name: 'Globex' },
    { entity_id: 'drivers', name: 'Drivers' },
    { entity_id: 'initech', name: 'Initech' },
    { entity_id: 'autopilot', name: 'Autopilot' },
  ],
  responses: [
    { report_number: 11, title: 'Acme responds' },
    { report_number: 13, title: 'Initech responds' },
  ],
};

test.describe('computeEntities', () => {
  test('Should list each entity with its incidents, related and harmed entities, and responses', async () => {
    const entities = computeEntities(input);

    expect(entities.map((entity) => entity.id)).toEqual([
      'acme',
      'globex',
      'drivers',
      'autopilot',
      'pedestrians',
      'initech',
    ]);

    const [acme, globex, , autopilot, pedestrians] = entities;

    expect(acme).toEqual({
      id: 'acme',
      name: 'Acme',
      incidentsAsDeveloper: [2],
      incidentsAsDeployer: [],
      incidentsAsBoth: [1],
      relatedEntities: ['globex', 'drivers', 'autopilot', 'pedestrians', 'initech'],
      incidentsHarmedBy: [3],
      harmedEntities: ['drivers', 'pedestrians'],
      responses: [
        { report_number: 11, title: 'Acme responds', incident_id: 1 },
        { report_number: 13, title: 'Initech responds', incident_id: 3 },
      ],
      incidentsImplicatedSystems: [],
    });

    expect(globex.incidentsAsDeployer).toEqual([1, 2]);
    expect(globex.relatedEntities).toEqual(['acme', 'drivers', 'autopilot', 'pedestrians']);

    expect(autopilot.incidentsImplicatedSystems).toEqual([1, 3]);
    expect(autopilot.harmedEntities).toEqual(['drivers', 'acme']);

    // Entities without a record are named by their id
    expect(pedestrians.name).toBe('pedestrians');
    expect(pedestrians.relatedEntities).toEqual(['globex', 'acme', 'drivers']);
  });

  test('Should allow data that has not loaded yet', async () => {
    // As the incident history page calls it before its data arrives
    expect(computeEntities({ incidents: [{}], entities: undefined, responses: [] })).toEqual([]);
  });
});
