import { expect } from '@playwright/test';
import { test } from '../../utils';
import { journalFeedItems } from '../../../src/utils/journalFeed';

test.describe('AI Incident Review feed', () => {
  test('Lists the articles newest first with their numbers', async () => {
    const items = journalFeedItems({
      site: { siteMetadata: { siteUrl: 'https://incidentdatabase.ai' } },
      allPrismicBlog: {
        nodes: [
          {
            articleNumber: 54,
            data: {
              slug: 'incident-report-2026-august-september-october',
              date: '2026-11-06',
              author: 'Daniel Atherton',
              metadescription: 'New incidents.',
              title: { text: 'AI Incident Roundup – August, September, and October 2026' },
            },
          },
        ],
      },
      allMdx: {
        nodes: [
          {
            articleNumber: 1,
            fields: { title: 'The First Taxonomy of AI Incidents', previewText: 'Preview' },
            frontmatter: {
              slug: '/journal/the-first-taxonomy-of-ai-incidents',
              date: '2021-07-08',
              author: 'Sean McGregor',
              metaDescription: '',
            },
          },
        ],
      },
    });

    expect(items).toEqual([
      {
        title: 'AI Incident Roundup – August, September, and October 2026',
        description: 'AI Incident Review, Article 54. New incidents.',
        url: 'https://incidentdatabase.ai/journal/incident-report-2026-august-september-october/',
        guid: 'https://incidentdatabase.ai/journal/incident-report-2026-august-september-october/',
        author: 'Daniel Atherton',
        date: 'Fri, 06 Nov 2026 00:00:00 GMT',
      },
      {
        title: 'The First Taxonomy of AI Incidents',
        description: 'AI Incident Review, Article 1. Preview',
        url: 'https://incidentdatabase.ai/journal/the-first-taxonomy-of-ai-incidents/',
        guid: 'https://incidentdatabase.ai/journal/the-first-taxonomy-of-ai-incidents/',
        author: 'Sean McGregor',
        date: 'Thu, 08 Jul 2021 00:00:00 GMT',
      },
    ]);
  });
});
