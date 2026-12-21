import { expect } from '@playwright/test';
import { test } from '../../utils';
import { localizedExcludedPaths, isExcludedFromSitemap, robotsTxt } from '../../../src/utils/crawlers';
import config from '../../../config';

const languages = ['en', 'es', 'fr', 'ja'];

const options = {
  productionSiteUrl: 'https://incidentdatabase.ai',
  paths: ['/account', '/apps/csettool', '/api/'],
  languages,
  defaultLanguage: 'en',
};

test.describe('Crawlers', () => {
  test('Should let crawlers index the login and signup pages', async () => {
    expect(config.crawlerExcludedPaths).not.toContain('/login');
    expect(config.crawlerExcludedPaths).not.toContain('/signup');
  });

  test('Should list each excluded path in every language', async () => {
    expect(localizedExcludedPaths(options)).toEqual([
      '/account', '/apps/csettool', '/api/',
      '/es/account', '/es/apps/csettool', '/es/api/',
      '/fr/account', '/fr/apps/csettool', '/fr/api/',
      '/ja/account', '/ja/apps/csettool', '/ja/api/',
    ]);
  });

  test('Should disallow the excluded paths in production and point at the sitemap', async () => {
    const robots = robotsTxt({ ...options, siteUrl: 'https://incidentdatabase.ai' });

    expect(robotsTxt({ ...options, siteUrl: 'https://incidentdatabase.ai/' })).toEqual(robots);

    expect(robots).toContain('User-agent: *\n');
    expect(robots).toContain('Disallow: /apps/csettool\n');
    expect(robots).toContain('Disallow: /ja/account\n');
    expect(robots).toContain('Sitemap: https://incidentdatabase.ai/sitemap-index.xml\n');
    expect(robots).not.toContain('Disallow: /\n');
  });

  test('Should disallow everything on staging and deploy previews', async () => {
    for (const siteUrl of ['https://staging-aiid.netlify.app', 'https://pr-4232--staging-aiid.netlify.app']) {
      const robots = robotsTxt({ ...options, siteUrl });

      expect(robots).toContain('User-agent: *\nDisallow: /\n');
      expect(robots).not.toContain('Sitemap:');
    }
  });

  test('Should leave excluded pages and client-only routes out of the sitemap', async () => {
    expect(isExcludedFromSitemap('/account/', '/account')).toBe(true);
    expect(isExcludedFromSitemap('/es/apps/csettool/[incident_id]/', '/es/apps/csettool')).toBe(true);
    expect(isExcludedFromSitemap('/cite/new/[id]/', '/account')).toBe(true);

    // Paths match by segment, not by prefix
    expect(isExcludedFromSitemap('/account-help/', '/account')).toBe(false);
    expect(isExcludedFromSitemap('/es/account/', '/account')).toBe(false);
    expect(isExcludedFromSitemap('/cite/1/', '/cite/edit')).toBe(false);
    expect(isExcludedFromSitemap('/api-spec/', '/api/')).toBe(false);
  });
});
