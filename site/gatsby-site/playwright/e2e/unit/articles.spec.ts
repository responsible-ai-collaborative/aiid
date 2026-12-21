import fs from 'fs';
import path from 'path';
import { expect } from '@playwright/test';
import { test } from '../../utils';
import {
  articlePath,
  articleProblems,
  articleTypes,
  catalogArticles,
} from '../../../src/utils/articles';

const numbers = (catalog: Map<string, { number: number }>) =>
  Object.fromEntries([...catalog].map(([path, { number }]) => [path, number]));

test.describe('AI Incident Review catalog', () => {
  test('Numbers articles without a number in publication order', async () => {
    const catalog = catalogArticles([
      { path: '/journal/c', date: '2024-02-08', firstPublished: '2024-02-08T20:02:41+0000' },
      { path: '/journal/a', date: '2021-07-08' },
      { path: '/journal/b', date: '2023-03-07' },
    ]);

    expect(numbers(catalog)).toEqual({ '/journal/a': 1, '/journal/b': 2, '/journal/c': 3 });
  });

  test('Counts an article once across its translations', async () => {
    const catalog = catalogArticles([
      { path: '/journal/a', date: '2021-07-08' },
      { path: '/journal/b', date: '2023-03-07' },
      { path: '/journal/b', date: '2023-03-07' },
      { path: '/journal/c', date: '2024-01-09' },
    ]);

    expect(catalog.size).toBe(3);
    expect(catalog.get('/journal/c')?.number).toBe(3);
  });

  test('Orders same-day articles by first publication, then by path', async () => {
    const catalog = catalogArticles([
      { path: '/journal/report', date: '2024-08-12', firstPublished: '2024-08-12T04:16:43+0000' },
      { path: '/journal/call', date: '2024-08-12', firstPublished: '2024-08-12T20:13:41+0000' },
      { path: '/journal/z-mdx', date: '2022-12-15' },
      { path: '/journal/a-mdx', date: '2022-12-15' },
      { path: '/journal/b', date: new Date('2022-03-29T00:00:00Z') },
    ]);

    expect(numbers(catalog)).toEqual({
      '/journal/b': 1,
      '/journal/a-mdx': 2,
      '/journal/z-mdx': 3,
      '/journal/report': 4,
      '/journal/call': 5,
    });
  });

  test('Keeps the numbers articles give and fills the gaps in publication order', async () => {
    const catalog = catalogArticles([
      { path: '/journal/a', date: '2025-01-01', number: 1, type: 'News' },
      { path: '/journal/b', date: '2020-01-01', number: '3', type: 'research' },
      { path: '/journal/new-later', date: '2026-12-01' },
      { path: '/journal/new-backdated', date: '2019-01-01' },
    ]);

    expect(numbers(catalog)).toEqual({
      '/journal/a': 1,
      '/journal/b': 3,
      '/journal/new-backdated': 2,
      '/journal/new-later': 4,
    });
    expect(catalog.get('/journal/a')).toEqual({ number: 1, type: 'news', numbered: true });
    expect(catalog.get('/journal/new-later')).toEqual({ number: 4, type: null, numbered: false });
  });

  test("Takes the number and type from any of an article's languages", async () => {
    const catalog = catalogArticles([
      { path: '/journal/a', date: '2021-07-08' },
      { path: '/journal/a', date: '2021-07-08', number: 7, type: 'Roundup' },
    ]);

    expect([...catalog]).toEqual([['/journal/a', { number: 7, type: 'roundup', numbered: true }]]);
  });

  test('Reports and sets aside invalid, conflicting and shared numbers and types', async () => {
    const articles = [
      { path: '/journal/invalid', date: '2021-01-01', number: 0, type: 'essay' },
      { path: '/journal/mixed', date: '2022-01-01', number: 2, type: 'news' },
      { path: '/journal/mixed', date: '2022-01-01', number: 3, type: 'research' },
      { path: '/journal/first', date: '2023-01-01', number: 5 },
      { path: '/journal/second', date: '2023-02-01', number: 5 },
      { path: '/journal/fine', date: '2023-03-01', number: 1, type: 'commentary' },
    ];

    expect(articleProblems(articles)).toEqual([
      '/journal/invalid has an invalid article number: 0',
      '/journal/invalid has an unknown article type: essay',
      '/journal/mixed gives different article numbers: 2, 3',
      '/journal/mixed gives different article types: news, research',
      'Article number 5 is given to more than one article: /journal/first, /journal/second',
    ]);

    // Articles whose numbers can't be used take the free numbers in publication order
    expect(numbers(catalogArticles(articles))).toEqual({
      '/journal/fine': 1,
      '/journal/invalid': 2,
      '/journal/mixed': 3,
      '/journal/first': 4,
      '/journal/second': 5,
    });
  });

  test('MDX articles give valid, unique numbers and types', async () => {
    const blog = path.resolve('./blog');

    const given = fs
      .readdirSync(blog)
      .map((folder) => path.join(blog, folder, 'index.mdx'))
      .filter((file) => fs.existsSync(file))
      .map((file) => {
        const frontMatter = fs.readFileSync(file, 'utf8').split('\n---')[0];

        const value = (key: string) =>
          frontMatter.match(new RegExp(`^${key}:\\s*'?([^'\\n]*)'?\\s*$`, 'm'))?.[1];

        return { file, number: Number(value('articleNumber')), type: value('articleType') };
      });

    expect(given.length).toBeGreaterThan(0);

    for (const { file, number, type } of given) {
      expect(Number.isInteger(number) && number > 0, file).toBe(true);
      expect(articleTypes, file).toContain(type);
    }

    expect(new Set(given.map(({ number }) => number)).size).toBe(given.length);
  });

  test('Builds article paths under /journal', async () => {
    expect(articlePath('incident-report-2024-january')).toBe(
      '/journal/incident-report-2024-january'
    );
  });
});
