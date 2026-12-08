import { expect } from '@playwright/test';
import { test } from '../../utils';
import { articlePath, numberArticles } from '../../../src/utils/articles';

test.describe('AI Incident Review article numbers', () => {
  test('Numbers articles in publication order', async () => {
    const numbers = numberArticles([
      { path: '/journal/c', date: '2024-02-08', firstPublished: '2024-02-08T20:02:41+0000' },
      { path: '/journal/a', date: '2021-07-08' },
      { path: '/journal/b', date: '2023-03-07' },
    ]);

    expect([...numbers]).toEqual([
      ['/journal/a', 1],
      ['/journal/b', 2],
      ['/journal/c', 3],
    ]);
  });

  test('Counts an article once across its translations', async () => {
    const numbers = numberArticles([
      { path: '/journal/a', date: '2021-07-08' },
      { path: '/journal/b', date: '2023-03-07' },
      { path: '/journal/b', date: '2023-03-07' },
      { path: '/journal/b', date: '2023-03-07' },
      { path: '/journal/c', date: '2024-01-09' },
    ]);

    expect(numbers.size).toBe(3);
    expect(numbers.get('/journal/c')).toBe(3);
  });

  test('Orders same-day articles by first publication, then by path', async () => {
    const numbers = numberArticles([
      { path: '/journal/report', date: '2024-08-12', firstPublished: '2024-08-12T04:16:43+0000' },
      { path: '/journal/call', date: '2024-08-12', firstPublished: '2024-08-12T20:13:41+0000' },
      { path: '/journal/z-mdx', date: '2022-12-15' },
      { path: '/journal/a-mdx', date: '2022-12-15' },
    ]);

    expect(numbers.get('/journal/a-mdx')).toBe(1);
    expect(numbers.get('/journal/z-mdx')).toBe(2);
    expect(numbers.get('/journal/report')).toBe(3);
    expect(numbers.get('/journal/call')).toBe(4);
  });

  test('Reads unquoted front matter dates', async () => {
    const numbers = numberArticles([
      { path: '/journal/b', date: '2022-07-20' },
      { path: '/journal/a', date: new Date('2022-03-29T00:00:00Z') },
    ]);

    expect(numbers.get('/journal/a')).toBe(1);
  });

  test('Builds article paths under /journal', async () => {
    expect(articlePath('incident-report-2024-january')).toBe(
      '/journal/incident-report-2024-january'
    );
  });
});
