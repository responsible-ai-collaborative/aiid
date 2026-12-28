import { expect } from '@playwright/test';
import {
  packSpatialClassifications,
  spatialAxes,
  spatialClassifications,
  unpackSpatialClassifications,
} from '../../../src/utils/spatialAxes';
import { test } from '../../utils';

const classification = (
  incident_id: number,
  namespace: string,
  values: Record<string, unknown>
) => ({
  incidents: [{ incident_id }],
  namespace,
  attributes: Object.entries(values).map(([short_name, value]) => ({
    short_name,
    value_json: JSON.stringify(value),
  })),
});

const taxa = [
  {
    namespace: 'GMF',
    field_list: [
      { short_name: 'Goal' },
      { short_name: 'Notes' },
      { short_name: 'Hidden', hide_search: true },
    ],
  },
  { namespace: 'CSETv1', field_list: [{ short_name: 'Sector of Deployment' }] },
];

const classifications = [
  classification(1, 'GMF', { Goal: 'Chatbot', Notes: 'first', Hidden: 'x' }),
  classification(2, 'GMF', { Goal: 'Chatbot', Notes: 'second', Hidden: 'x' }),
  classification(3, 'GMF', { Goal: 'Translation', Notes: 'third', Hidden: 'y' }),
  classification(1, 'CSETv1', { 'Sector of Deployment': 'Education' }),
];

const options = { classifications, taxa, csetClassifications: [] };

test.describe('Spatial view axes', () => {
  test('Should offer fields with several values that incidents share, unless hidden', async () => {
    // Notes never repeat, Hidden is hidden, the CSETv1 field has one value
    expect(spatialAxes(options)).toEqual(['GMF::Goal']);
  });

  test("Should keep only the offered fields' attributes, and the default axis", async () => {
    expect(spatialClassifications(options)).toEqual([
      classification(1, 'GMF', { Goal: 'Chatbot' }),
      classification(2, 'GMF', { Goal: 'Chatbot' }),
      classification(3, 'GMF', { Goal: 'Translation' }),
      classification(1, 'CSETv1', { 'Sector of Deployment': 'Education' }),
    ]);
  });

  test('Should unpack exactly what was packed', async () => {
    const packed = JSON.parse(JSON.stringify(packSpatialClassifications(classifications)));

    expect(packed.fields.GMF).toEqual(['Goal', 'Notes', 'Hidden']);
    expect(unpackSpatialClassifications(packed)).toEqual(classifications);
  });
});
