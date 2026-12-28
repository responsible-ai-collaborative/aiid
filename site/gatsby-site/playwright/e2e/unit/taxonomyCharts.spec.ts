import { expect } from '@playwright/test';
import { taxonomyChartCounts } from '../../../src/utils/taxonomyCharts';
import { test } from '../../utils';

const classification = (namespace: string, values: Record<string, unknown>) => ({
  namespace,
  attributes: Object.entries(values).map(([short_name, value]) => ({
    short_name,
    value_json: JSON.stringify(value),
  })),
});

const harm = { 'AI Harm Level': 'AI tangible harm event' };

test.describe('Taxonomy chart counts', () => {
  test('Should skip attributes stored without a value', async () => {
    // Stored classifications can lack value_json; the resolver reads them as stored, not through
    // a query that would give null
    const counts = taxonomyChartCounts({
      namespace: 'GMF',
      axes: ['Known AI Goal', 'Potential AI Goal'],
      classifications: [
        {
          namespace: 'GMF',
          attributes: [
            { short_name: 'Known AI Goal', value_json: '["Chatbot"]' },
            { short_name: 'Potential AI Goal' },
            { short_name: 'Publish', value_json: null },
          ],
        },
      ],
    });

    expect(counts).toEqual({ 'Known AI Goal': { Chatbot: 1 }, 'Potential AI Goal': {} });
  });

  test('Should count categories of published classifications on the given axes', async () => {
    const counts = taxonomyChartCounts({
      namespace: 'GMF',
      axes: ['Known AI Goal', 'Missing Axis'],
      classifications: [
        classification('GMF', { 'Known AI Goal': ['Chatbot', 'Translation'] }),
        classification('GMF', { 'Known AI Goal': ['Chatbot'] }),
        classification('GMF', { 'Known AI Goal': ['Chatbot'], Publish: false }),
        classification('MIT', { 'Known AI Goal': ['Chatbot'] }),
      ],
    });

    expect(counts).toEqual({ 'Known AI Goal': { Chatbot: 2, Translation: 1 } });
  });

  test('Should count only AI harms in CSETv1', async () => {
    const counts = taxonomyChartCounts({
      namespace: 'CSETv1',
      axes: ['Sector of Deployment'],
      classifications: [
        classification('CSETv1', { ...harm, 'Sector of Deployment': 'Education' }),
        classification('CSETv1', { 'AI Harm Level': 'none', 'Sector of Deployment': 'Education' }),
      ],
    });

    expect(counts).toEqual({ 'Sector of Deployment': { Education: 1 } });
  });

  test('Should group all but the nine largest categories as "All Others"', async () => {
    const classifications = [];

    for (let i = 1; i <= 11; i++) {
      for (let n = 0; n < i; n++) {
        classifications.push(classification('MIT', { Entity: `Category ${i}` }));
      }
    }

    const { Entity } = taxonomyChartCounts({ namespace: 'MIT', axes: ['Entity'], classifications });

    expect(Object.keys(Entity)).toHaveLength(10);
    expect(Entity['All Others']).toBe(1 + 2);
    expect(Entity['Category 11']).toBe(11);
    expect(Entity['Category 2']).toBeUndefined();
  });
});
