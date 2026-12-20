import { expect } from '@playwright/test';
import { test } from '../../utils';
import {
  articlePath,
  articleTypes,
  catalogArticles,
  journalRecord,
} from '../../../src/utils/articles';

const numbers = (catalog: Map<string, { number: number }>) =>
  Object.fromEntries([...catalog].map(([path, { number }]) => [path, number]));

test.describe('AI Incident Review catalog', () => {
  test('Numbers unrecorded articles in publication order', async () => {
    const catalog = catalogArticles(
      [
        { path: '/journal/c', date: '2024-02-08', firstPublished: '2024-02-08T20:02:41+0000' },
        { path: '/journal/a', date: '2021-07-08' },
        { path: '/journal/b', date: '2023-03-07' },
      ],
      []
    );

    expect(numbers(catalog)).toEqual({ '/journal/a': 1, '/journal/b': 2, '/journal/c': 3 });
  });

  test('Counts an article once across its translations', async () => {
    const catalog = catalogArticles(
      [
        { path: '/journal/a', date: '2021-07-08' },
        { path: '/journal/b', date: '2023-03-07' },
        { path: '/journal/b', date: '2023-03-07' },
        { path: '/journal/c', date: '2024-01-09' },
      ],
      []
    );

    expect(catalog.size).toBe(3);
    expect(catalog.get('/journal/c')?.number).toBe(3);
  });

  test('Orders same-day articles by first publication, then by path', async () => {
    const catalog = catalogArticles(
      [
        { path: '/journal/report', date: '2024-08-12', firstPublished: '2024-08-12T04:16:43+0000' },
        { path: '/journal/call', date: '2024-08-12', firstPublished: '2024-08-12T20:13:41+0000' },
        { path: '/journal/z-mdx', date: '2022-12-15' },
        { path: '/journal/a-mdx', date: '2022-12-15' },
        { path: '/journal/b', date: new Date('2022-03-29T00:00:00Z') },
      ],
      []
    );

    expect(numbers(catalog)).toEqual({
      '/journal/b': 1,
      '/journal/a-mdx': 2,
      '/journal/z-mdx': 3,
      '/journal/report': 4,
      '/journal/call': 5,
    });
  });

  test('Keeps recorded numbers when dates change or articles go away', async () => {
    const record = [
      { number: 1, path: '/journal/a', type: 'news' },
      { number: 2, path: '/journal/b', type: 'research', doi: '10.5281/zenodo.1' },
      { number: 3, path: '/journal/removed', type: 'roundup' },
    ];

    const catalog = catalogArticles(
      [
        { path: '/journal/b', date: '2020-01-01' },
        { path: '/journal/a', date: '2025-01-01' },
        { path: '/journal/new-later', date: '2026-12-01' },
        { path: '/journal/new-backdated', date: '2019-01-01' },
      ],
      record
    );

    expect(numbers(catalog)).toEqual({
      '/journal/a': 1,
      '/journal/b': 2,
      '/journal/removed': 3,
      '/journal/new-backdated': 4,
      '/journal/new-later': 5,
    });
    expect(catalog.get('/journal/b')).toEqual({
      number: 2,
      type: 'research',
      doi: '10.5281/zenodo.1',
      recorded: true,
    });
    expect(catalog.get('/journal/new-later')).toEqual({
      number: 5,
      type: null,
      doi: null,
      recorded: false,
    });
  });

  test('Has a valid record of articles', async () => {
    expect(journalRecord.map(({ number }) => number)).toEqual(
      journalRecord.map((_, index) => index + 1)
    );
    expect(new Set(journalRecord.map(({ path }) => path)).size).toBe(journalRecord.length);

    for (const article of journalRecord) {
      expect(article.path).toMatch(/^\/journal\/[a-z0-9-]+$/);
      expect(articleTypes).toContain(article.type);
      // Articles in the record have a DOI only once one is minted
      const { doi } = article as { doi?: string | null };

      if (doi) {
        expect(doi).toMatch(/^10\.\d{4,9}\/\S+$/);
      }
    }
  });

  test('Builds article paths under /journal', async () => {
    expect(articlePath('incident-report-2024-january')).toBe(
      '/journal/incident-report-2024-january'
    );
  });
});
