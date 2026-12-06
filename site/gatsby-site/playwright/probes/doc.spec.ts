import { test } from '../utils';
import { expect } from '@playwright/test';

test.describe('Docs', () => {

  test('Should load mdx document in English', async ({ page, skipOnEmptyEnvironment }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/terms-of-use');

    await expect(page.locator('.titleWrapper h1')).toHaveText('Terms of Use');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('By accessing or using the Site and associated documentation, data and Database, you agree to be legally bound by and comply with the terms described herein');

  });

  test('Should load mdx doc in spanish', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('es');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/es/terms-of-use');

    await expect(page.locator('.titleWrapper h1')).toHaveText('Términos de Uso');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('Al acceder o utilizar el Sitio y la documentación, los datos y la Base de Datos asociados, usted acepta estar legalmente obligado');

  });

  test('Should load mdx doc in french', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('fr');
    
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/fr/terms-of-use');

    await expect(page.locator('.titleWrapper h1')).toHaveText("Conditions d'utilisation");

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain("En accédant au Site et à la documentation, aux données et à la Base de données associées, ou en les utilisant, vous acceptez d'être légalement lié");

  });

  test('Should load mdx doc in japanese', async ({ page, skipOnEmptyEnvironment, skipIfLanguageUnavailable }) => {
    await skipIfLanguageUnavailable('ja');
    await page.setViewportSize({ width: 1280, height: 1000 });
    await page.goto('/ja/terms-of-use');

    await expect(page.locator('.titleWrapper h1')).toHaveText('利用規約');

    const div = await page.locator("[data-testid='doc-content']");
    const textContent = await div.textContent();
    expect(textContent).toContain('本サイトおよび関連文書、データ、データベースにアクセスまたは使用することにより');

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