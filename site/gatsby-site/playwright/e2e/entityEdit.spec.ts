import { conditionalIntercept, waitForRequest, test, query } from '../utils';
import entities from '../seeds/aiidprod/entities';
import { expect } from '@playwright/test';
import { init } from '../memory-mongo';
import gql from 'graphql-tag';

test.describe('Edit Entity', () => {
  const entity_id = 'entity-1';
  const url = `/entities/edit?entity_id=${entity_id}`;

  function isDateApproximatelyEqual(expectedDate, actualDate, toleranceInSeconds = 5) {
    const expectedTime = new Date(expectedDate).getTime();
    const actualTime = new Date(actualDate).getTime();
    return Math.abs(expectedTime - actualTime) <= toleranceInSeconds * 1000;
  }

  test('Should successfully edit Entity fields', async ({ page, login, skipOnEmptyEnvironment }) => {

    await init();

    await login();


    await page.goto(url);

    const values = {
      name: 'Google new',
    };

    for (const key in values) {
      await page.locator(`[name=${key}]`).fill(values[key]);
    }

    // Keeps the entity at its address. Moving it is tested below.
    await page.locator('[data-cy="entity-move-address"]').uncheck();

    await page.getByText("Save", { exact: true }).click();

    const now = new Date();

    await page.addInitScript(() => {
      Date.now = () => now.getTime();
    });

    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');

    const { data } = await query({
      query: gql`{
        entity(filter: { entity_id: { EQ: "${entity_id}" } }) {
          entity_id
          name
          created_at
          date_modified
        }
      }`,
    });

    expect(data.entity).toMatchObject({
      entity_id,
      created_at: entities[0].created_at,
      name: values.name,
    });

    expect(isDateApproximatelyEqual(data.entity.date_modified, now.toISOString())).toBe(true);

    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');
  });


  test('Should display an error message when editing Entity fails',
    async ({ page, login, skipOnEmptyEnvironment }) => {

      await login();

      await page.goto(url);

      const values = {
        name: 'Google new',
      };

      for (const key in values) {
        await page.locator(`[name=${key}]`).fill(values[key]);
      }

      await page.locator('[data-cy="entity-move-address"]').uncheck();

      await conditionalIntercept(
        page,
        '**/graphql',
        (req) => req.postDataJSON().operationName === 'UpdateEntity',
        {
          data: null,
          errors: [
            {
              message: 'Dummy error message',
            },
          ],
        },
        'UpdateEntity'
      );

      await page.getByText("Save", { exact: true }).click();

      const updateEntityRequest = await waitForRequest('UpdateEntity');
      expect(updateEntityRequest.postDataJSON().variables.input.entity_id).toBe(entity_id);
      expect(updateEntityRequest.postDataJSON().variables.input.name).toBe(values.name);

      await expect(page.locator('.tw-toast')).toContainText('Error updating Entity.');
    }
  );

  test('Should move an Entity to the address its new name gives', async ({ page, login, skipOnEmptyEnvironment }) => {

    // SEE: #4067

    await init();

    await login();

    await page.goto(url);

    await page.locator('[name=name]').fill('Entity One');

    await expect(page.locator('[data-cy="entity-move-address"]')).toBeChecked();

    await expect(page.getByText('Move it to /entities/entity-one')).toBeVisible();

    await page.getByText("Save", { exact: true }).click();

    await expect(page.locator('[data-cy="toast"]').first()).toContainText('Its address is now /entities/entity-one');

    await expect(page).toHaveURL(/entities\/edit\/?\?entity_id=entity-one$/);

    await expect(page.locator('[name=name]')).toHaveValue('Entity One');

    await expect(page.locator('[data-cy="entity-move-address"]')).toHaveCount(0);

    const { data } = await query({
      query: gql`{
        old: entity(filter: { entity_id: { EQ: "entity-1" } }) { entity_id }
        moved: entity(filter: { entity_id: { EQ: "entity-one" } }) { entity_id name }
        incident(filter: { incident_id: { EQ: 1 } }) { AllegedDeployerOfAISystem { entity_id } }
      }`,
    });

    expect(data.old).toBeNull();

    expect(data.moved).toEqual({ entity_id: 'entity-one', name: 'Entity One' });

    expect(data.incident.AllegedDeployerOfAISystem.map((e: { entity_id: string }) => e.entity_id)).toContain('entity-one');
  });

  test('Should add an Entity to many incidents after reviewing the changes', async ({ page, login, skipOnEmptyEnvironment }) => {

    // SEE: #4093

    await init();

    await login();

    await page.goto('/entities/edit?entity_id=kronos');

    await page.locator('[data-cy="add-to-incidents-field"]').selectOption('developer');

    await page.locator('[data-cy="add-to-incidents-ids"]').fill('1-3, 999, abc');

    await expect(page.locator('[data-cy="add-to-incidents-invalid"]')).toContainText('abc');

    await expect(page.locator('[data-cy="add-to-incidents-review"]')).toBeDisabled();

    await page.locator('[data-cy="add-to-incidents-ids"]').fill('1-3, 999');

    await page.locator('[data-cy="add-to-incidents-review"]').click();

    const preview = page.locator('[data-cy="add-to-incidents-preview"]');

    await expect(preview.locator('li')).toHaveCount(2);

    await expect(preview).toContainText('Already listed it: #3');

    await expect(preview).toContainText('Not found: #999');

    await page.locator('[data-cy="add-to-incidents-button"]').click();

    await expect(page.locator('[data-cy="toast"]').first()).toContainText('Added to 2 incidents.');

    await expect(page.locator('[data-cy="add-to-incidents-result"]')).toContainText('#1, #2');

    const { data } = await query({
      query: gql`{
        incidents(filter: { incident_id: { IN: [1, 2, 3] } }) {
          incident_id
          AllegedDeveloperOfAISystem { entity_id }
        }
      }`,
    });

    for (const incident of data.incidents) {
      expect(incident.AllegedDeveloperOfAISystem.filter((e: { entity_id: string }) => e.entity_id === 'kronos')).toHaveLength(1);
    }
  });

  test('Should delete an Entity and remove it from the incidents that referred to it', async ({ page, login, skipOnEmptyEnvironment }) => {

    // Deleting is for a tag that should not exist at all, as opposed to merging a
    // duplicate. SEE: #4036

    await init();

    await login();

    const before = await query({
      query: gql`{
        incidents(filter: { incident_id: { IN: [1, 2, 3, 4] } }) {
          incident_id
          AllegedDeployerOfAISystem { entity_id }
          AllegedDeveloperOfAISystem { entity_id }
          AllegedHarmedOrNearlyHarmedParties { entity_id }
          implicated_systems { entity_id }
        }
      }`,
    });

    const refersTo = (incident) =>
      [
        ...incident.AllegedDeployerOfAISystem,
        ...incident.AllegedDeveloperOfAISystem,
        ...incident.AllegedHarmedOrNearlyHarmedParties,
        ...incident.implicated_systems,
      ].some((e) => e.entity_id === entity_id);

    const referencingBefore = before.data.incidents.filter(refersTo).map((i) => i.incident_id);

    expect(referencingBefore.length).toBeGreaterThan(0);

    await page.goto(url);

    await expect(page.locator('[data-cy="delete-entity-btn"]')).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());

    await page.locator('[data-cy="delete-entity-btn"]').click();

    await expect(page.locator('[data-cy="toast"]').first()).toContainText(
      `Removed from ${referencingBefore.length} incident(s)`
    );

    await page.waitForURL('**/entities/');

    const { data } = await query({
      query: gql`{
        entity(filter: { entity_id: { EQ: "${entity_id}" } }) { entity_id }
        incidents(filter: { incident_id: { IN: [1, 2, 3, 4] } }) {
          incident_id
          AllegedDeployerOfAISystem { entity_id }
          AllegedDeveloperOfAISystem { entity_id }
          AllegedHarmedOrNearlyHarmedParties { entity_id }
          implicated_systems { entity_id }
        }
      }`,
    });

    expect(data.entity).toBeNull();

    expect(data.incidents.filter(refersTo)).toEqual([]);
  });

  test('Should successfully add Entity Relationship', async ({ page, login, skipOnEmptyEnvironment }) => {
  
    await init();
    await login();
  
    await page.goto(url);
  
    await page.locator('[data-cy="entity-relationships"]').fill("Entity 2");
    await page.locator("#ta-entity-relationships-item-0").click();
  
    await page.getByText("Save", { exact: true }).click();
  
    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');

    const { data: entityRelationships } = await query({
      query: gql`{
        entity_relationships(filter: { sub: { EQ: "${entity_id}" } }) {
          sub {
            entity_id
          }
          obj {
            entity_id
          }
        }
      }`,
    });

    expect(entityRelationships.entity_relationships).toHaveLength(1);
  
    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');
  });

  test('Should successfully remove Entity Relationship', async ({ page, login, skipOnEmptyEnvironment }) => {
  
    await init({
      aiidprod: {
        entity_relationships: [
          {
            sub: 'entity-2',
            obj: entity_id,
            is_symmetric: true,
          },
        ],
      },
    });
    await login();
  
    await page.goto(`/entities/edit?entity_id=${entity_id}`);

    await page.locator('.rbt.Typeahead .rbt-token-remove-button').first().click();
  
    await page.getByText("Save", { exact: true }).click();
  
    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');

    const { data: entityRelationships } = await query({
      query: gql`{
        entity_relationships(filter: { sub: { EQ: "${entity_id}" } }) {
          sub {
            entity_id
          }
          obj {
            entity_id
          }
        }
      }`,
    });

    expect(entityRelationships.entity_relationships).toHaveLength(0);
  
    await expect(page.locator('.tw-toast')).toContainText('Entity updated successfully.');
  });
});
