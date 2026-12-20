import { expect } from '@playwright/test';
import { test } from '../../utils';
import { processEntities } from '../../../src/utils/entities';

// Names that only differ in case share an entity id, and the API refuses a link that lists an
// id twice ("Invalid linked ids", Sentry AIID-DN). SEE: src/utils/entities.js
test('Lists each entity id once, creating new entities once', async () => {
  const created: string[] = [];

  const createEntityMutation = async ({ variables }: any) => {
    created.push(variables.update.entity_id);
  };

  const result = await processEntities(
    [{ entity_id: 'turnitin', name: 'Turnitin' }],
    [
      'Turnitin',
      'AI text detection system developers',
      'AI Text Detection System Developers',
      'turnitin',
    ],
    createEntityMutation
  );

  expect(result).toEqual({ link: ['turnitin', 'ai-text-detection-system-developers'] });

  expect(created).toEqual(['ai-text-detection-system-developers']);
});
