import path from 'path';
import sinon from 'sinon';
import createBlogPages from '../../../page-creators/createBlogPages';
import { journalRecord } from '../../../src/utils/articles';
import { CreatePagesArgs } from 'gatsby';
import { expect } from '@playwright/test';
import { test } from '../../utils';

test.describe('createBlogPages', () => {
  test('Creates AI Incident Review articles under /journal', async () => {
    const graphql = sinon.stub().resolves({
      data: {
        allPrismicBlog: {
          nodes: [
            {
              uid: 'incident-report-2024-january',
              data: { slug: 'incident-report-2024-january', language: 'en', date: '2024-02-08' },
            },
            {
              uid: 'a-new-article',
              data: { slug: 'a-new-article', language: 'en', date: '2027-01-15' },
            },
          ],
        },
        mdxBlogPosts: {
          nodes: [
            {
              absolutePath: 'blog/the-first-taxonomy-of-ai-incidents/index.mdx',
              childMdx: {
                frontmatter: { slug: '/journal/the-first-taxonomy-of-ai-incidents' },
                internal: { contentFilePath: 'blog/the-first-taxonomy-of-ai-incidents/index.mdx' },
              },
            },
          ],
        },
      },
    });

    const createPage = sinon.spy();

    const reporter = { warn: sinon.spy() };

    await createBlogPages(graphql as unknown as CreatePagesArgs['graphql'], createPage, {
      languages: [{ code: 'en', hrefLang: 'en-US' }],
      reporter,
    });

    expect(
      createPage.calledWithMatch({
        path: '/journal/incident-report-2024-january',
        component: path.resolve('./src/templates/prismicBlogPost.js'),
        context: { slug: 'incident-report-2024-january' },
      })
    ).toBe(true);

    expect(
      createPage.calledWithMatch({
        path: '/journal/the-first-taxonomy-of-ai-incidents',
        component: `${path.resolve(
          './src/templates/post.js'
        )}?__contentFilePath=blog/the-first-taxonomy-of-ai-incidents/index.mdx`,
      })
    ).toBe(true);

    expect(createPage.args.every(([page]) => page.path.startsWith('/journal/'))).toBe(true);

    // Only the article missing from data/journal-articles.json is reported, with its next number
    expect(reporter.warn.calledOnce).toBe(true);
    expect(reporter.warn.firstCall.args[0]).toMatch(
      new RegExp(`: ${journalRecord.length + 1} /journal/a-new-article$`)
    );
  });

  test('Reports DOIs that are left off the articles', async () => {
    const graphql = sinon.stub().resolves({
      data: {
        allPrismicBlog: {
          nodes: [
            {
              uid: 'incident-report-2024-january',
              data: {
                slug: 'incident-report-2024-january',
                language: 'en',
                date: '2024-02-08',
                doi: '10.5281/zenodo.9',
              },
            },
          ],
        },
        mdxBlogPosts: {
          nodes: [
            {
              absolutePath: 'blog/the-first-taxonomy-of-ai-incidents/index.mdx',
              childMdx: {
                frontmatter: {
                  slug: '/journal/the-first-taxonomy-of-ai-incidents',
                  doi: '10.5281/zenodo.9',
                },
                internal: { contentFilePath: 'blog/the-first-taxonomy-of-ai-incidents/index.mdx' },
              },
            },
          ],
        },
      },
    });

    const reporter = { warn: sinon.spy() };

    await createBlogPages(graphql as unknown as CreatePagesArgs['graphql'], sinon.spy(), {
      languages: [{ code: 'en', hrefLang: 'en-US' }],
      reporter,
    });

    expect(reporter.warn.calledOnce).toBe(true);
    expect(reporter.warn.firstCall.args[0]).toBe(
      'AI Incident Review DOI not shown: 10.5281/zenodo.9 is given for more than one article: ' +
        '/journal/incident-report-2024-january, /journal/the-first-taxonomy-of-ai-incidents'
    );
  });
});
