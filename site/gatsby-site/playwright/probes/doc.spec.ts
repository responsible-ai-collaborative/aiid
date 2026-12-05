import { test } from '../utils';
import { expect } from '@playwright/test';

test.describe('Docs', () => {

  test('Should load mdx document in English', async ({ page, skipOnEmptyEnvironment }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/research/3-history');

    await expect(page.locator('.titleWrapper h1')).toHaveText('Initial Collection Methodology');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('The aviation industry in the United States is required by law to report incidents and accidents to the Federal Aviation Administration.');

  });

  test('Should load mdx doc in spanish', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('es');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/es/research/3-history');

    await expect(page.locator('.titleWrapper h1')).toHaveText('Metodología de recolección inicial');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('La industria de la aviación en los Estados Unidos está obligada por ley a informar incidentes y accidentes a la Administración Federal de Aviación.');

  });

  test('Should load mdx doc in french', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('fr');
    
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/fr/research/3-history');

    await expect(page.locator('.titleWrapper h1')).toHaveText('Méthodologie de collecte initiale');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain("L'industrie aéronautique aux États-Unis est tenue par la loi de signaler les incidents et les accidents à la Federal Aviation Administration.");

  });

  test('Should load mdx doc in japanese', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('ja');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/ja/research/3-history');

    await expect(page.locator('.titleWrapper h1')).toHaveText('初期収集方法論');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('アメリカの航空産業は法律により、インシデントや事故を連邦航空局に報告することが義務付けられています。');

  });

  test('Should load prismic doc post', async ({ page, skipOnEmptyEnvironment }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/about');

    await expect(page.locator('h1')).toHaveText('About');

    const div = await page.locator("[data-testid='markdown-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('Intelligent systems are currently prone to unforeseen and often dangerous failures when they are deployed to the real world.');

  });

  test('Should load prismic doc post in spanish', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('es');
    
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/es/about');

    await expect(page.locator('h1')).toHaveText('Acerca de');

    const div = await page.locator("[data-testid='markdown-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('Actualmente, los sistemas inteligentes son propensos a sufrir fallos imprevistos y, a menudo, peligrosos cuando se implementan en el mundo real.');

  });

  test('Should include outline in About page', async ({ page, skipOnEmptyEnvironment }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/about');

    const outlineItems = page.locator('[data-cy="outline"] > li');
    await expect(outlineItems).toHaveCount(7);

    await expect(page.locator('[data-cy="outline"]:has-text("Why \\"AI Incidents\\"?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("What is an Incident?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Current and Future Users")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("When Should You Report an Incident?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Board of Directors")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Collaborators")')).toBeVisible();

    await page.setViewportSize({ width: 800, height: 1000 });


    await expect(page.locator('[data-cy="outline"]:has-text("Why \\"AI Incidents\\"?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("What is an Incident?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Current and Future Users")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("When Should You Report an Incident?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Board of Directors")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Collaborators")')).not.toBeVisible();
  });

  test('Should include outline in Spanish About page', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('es');
    
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/es/about');

    const outlineItems = page.locator('[data-cy="outline"] > li');
    await expect(outlineItems).toHaveCount(7);

    await expect(page.locator('[data-cy="outline"]:has-text("¿Por qué \\"incidentes de IA\\"?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("¿Qué es un incidente?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Usuarios actuales y futuros")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("¿Cuándo debería informar un incidente?")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Junta Directiva")')).toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Colaboradores")')).toBeVisible();

    await page.setViewportSize({ width: 800, height: 1000 });

    await expect(page.locator('[data-cy="outline"]:has-text("¿Por qué \\"incidentes de IA\\"?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("¿Qué es un incidente?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Usuarios actuales y futuros")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("¿Cuándo debería informar un incidente?")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Junta Directiva")')).not.toBeVisible();
    await expect(page.locator('[data-cy="outline"]:has-text("Colaboradores")')).not.toBeVisible();
  });
});