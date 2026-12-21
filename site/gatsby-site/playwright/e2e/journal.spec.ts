import { expect } from '@playwright/test';
import { test } from '../utils';
import config from '../config';

// The first article, published 2021-07-08, is an MDX file in the repository, so its number is fixed.
const firstArticle = {
  path: '/journal/the-first-taxonomy-of-ai-incidents/',
  title: 'The First Taxonomy of AI Incidents',
  authors: 'Sean McGregor',
  date: '2021-07-08',
};

test.describe('AI Incident Review', () => {
  test('Should list the articles with their numbers and authors', async ({ page }) => {
    await page.goto('/journal/');

    await expect(page.locator('.titleWrapper h1')).toHaveText('AI Incident Review');
    await expect(page.getByTestId('journal-publisher')).toHaveText(
      /^Published by the Responsible AI Collaborative/
    );

    const preview = page.locator('.tw-post-listing > div', { hasText: firstArticle.title });

    await expect(preview.getByTestId('article-authors')).toHaveText(firstArticle.authors);
    await expect(preview.getByTestId('article-line')).toHaveText(
      `Article 1 · News · ${firstArticle.date}`
    );
  });

  test('Should head an article with its number, authors, and publication date', async ({
    page,
  }) => {
    await page.goto(firstArticle.path);

    await expect(page.locator('.titleWrapper h1')).toHaveText(firstArticle.title);
    await expect(
      page.locator('.titleWrapper a', { hasText: 'AI Incident Review' })
    ).toHaveAttribute('href', '/journal/');
    await expect(page.getByTestId('article-number')).toHaveText(/^\s*·\s*Article 1$/);
    await expect(page.getByTestId('article-type')).toHaveText(/^\s*·\s*News$/);
    await expect(page.getByTestId('article-authors')).toHaveText(firstArticle.authors);
    await expect(page.getByTestId('article-date')).toHaveText(`Published ${firstArticle.date}`);
    await expect(page.getByText(/Posted .* by/)).toHaveCount(0);
  });

  test('Should offer a citation of the article', async ({ page }) => {
    await page.goto(firstArticle.path);

    await expect(page.getByTestId('article-citation-text')).toHaveText(
      `${firstArticle.authors} (2021). ${firstArticle.title}. AI Incident Review, Article 1. Responsible AI Collaborative. ${config.SITE_URL}${firstArticle.path}`
    );
    await expect(page.getByTestId('article-bibtex')).toContainText('@article{aiir1,');
  });

  test('Should describe the article for Google Scholar', async ({ page }) => {
    await page.goto(firstArticle.path);

    const meta = (name: string) => page.locator(`head meta[name="${name}"]`);

    await expect(meta('citation_title')).toHaveAttribute('content', firstArticle.title);
    await expect(meta('citation_author')).toHaveAttribute('content', firstArticle.authors);
    await expect(meta('citation_publication_date')).toHaveAttribute('content', '2021/07/08');
    await expect(meta('citation_journal_title')).toHaveAttribute('content', 'AI Incident Review');
    await expect(page.locator('head meta[property="og:type"]')).toHaveAttribute(
      'content',
      'article'
    );

    const jsonLd = JSON.parse(
      (await page.locator('head script[type="application/ld+json"]').textContent()) ?? '{}'
    );

    expect(jsonLd['@type']).toBe('ScholarlyArticle');
    expect(jsonLd.isPartOf.name).toBe('AI Incident Review');
  });

  test('Should leave translations out of Google Scholar', async ({
    page,
    skipIfLanguageUnavailable,
  }) => {
    await skipIfLanguageUnavailable('es');

    await page.goto(`/es${firstArticle.path}`);

    await expect(page.getByTestId('article-citation-text')).toContainText(firstArticle.title);
    await expect(page.locator('head meta[name="citation_title"]')).toHaveCount(0);
  });

  test('Should keep the article number in translations', async ({
    page,
    skipIfLanguageUnavailable,
  }) => {
    await skipIfLanguageUnavailable('es');

    await page.goto(`/es${firstArticle.path}`);

    await expect(page.getByTestId('article-number')).toHaveText(/^\s*·\s*Artículo 1$/);
    await expect(page.getByTestId('article-type')).toHaveText(/^\s*·\s*Noticias$/);
    await expect(page.getByTestId('article-date')).toHaveText(`Publicado el ${firstArticle.date}`);
  });

  test('Should feature the latest article on the landing page', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText('Latest Article')).toBeVisible();
    await expect(page.getByTestId('article-line').first()).toHaveText(
      /^AI Incident Review · Article \d+ · ([^·]+ · )?\d{4}-\d{2}-\d{2}$/
    );
  });

  test('Should link the journal from the sidebar', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1000 });

    await page.goto('/');

    await expect(
      page.locator('a[href="/journal/"]').filter({ hasText: 'AI Incident Review' }).first()
    ).toBeAttached();
    await expect(page.locator('a[href="/blog/"]')).toHaveCount(0);
  });

  test('Should redirect the old blog addresses', async ({ page }) => {
    await page.goto('/blog/');
    await expect(page).toHaveURL(/\/journal\/$/);

    await page.goto('/blog/the-first-taxonomy-of-ai-incidents/');
    await expect(page).toHaveURL(new RegExp(`${firstArticle.path}$`));
    await expect(page.locator('.titleWrapper h1')).toHaveText(firstArticle.title);
  });

  test('Should redirect the old blog addresses in other languages', async ({
    page,
    skipIfLanguageUnavailable,
  }) => {
    await skipIfLanguageUnavailable('es');

    await page.goto('/es/blog/the-first-taxonomy-of-ai-incidents/');
    await expect(page).toHaveURL(new RegExp(`/es${firstArticle.path}$`));
  });
});
