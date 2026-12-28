import { expect } from '@playwright/test';
import { XMLParser } from 'fast-xml-parser';
import { test } from '../utils';
import config from '../config';

test.describe('AI Incident Review feed', () => {
  test('Should publish an RSS feed of the articles', async ({ page }) => {
    await page.goto('/journal/');

    await expect(
      page.locator(
        'head link[rel="alternate"][type="application/rss+xml"][title="AI Incident Review"]'
      )
    ).toHaveAttribute('href', '/journal/rss.xml');
    await expect(page.getByTestId('journal-feed-link')).toHaveAttribute('href', '/journal/rss.xml');

    const response = await page.request.get('/journal/rss.xml');

    expect(response.status()).toBe(200);

    const { rss } = new XMLParser().parse(await response.text());

    expect(rss.channel.title).toBe('AI Incident Review');

    const item = rss.channel.item.find(
      ({ title }) => title === 'The First Taxonomy of AI Incidents'
    );

    expect(item.link).toBe(`${config.SITE_URL}/journal/the-first-taxonomy-of-ai-incidents/`);
    expect(item.description).toMatch(/^AI Incident Review, Article 1\. /);
    expect(item['dc:creator']).toBe('Sean McGregor');
  });
});
