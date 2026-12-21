import path from 'path';
import sinon from 'sinon';
import createBlogPages from '../../../page-creators/createBlogPages';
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
              data: { slug: 'incident-report-2024-january', language: 'en' },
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

    await createBlogPages(graphql as unknown as CreatePagesArgs['graphql'], createPage, {
      languages: [{ code: 'en', hrefLang: 'en-US' }],
      reporter: { warn: sinon.spy() },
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
  });
});
