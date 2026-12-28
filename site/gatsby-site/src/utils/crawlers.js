// What crawlers are told: robots.txt (written by gatsby-node.js onPostBuild) and the pages the
// sitemap leaves out (gatsby-config.js). Both use config.crawlerExcludedPaths in every language.

const localePrefixes = (languages, defaultLanguage) =>
  languages.map((code) => (code === defaultLanguage ? '' : `/${code}`));

/** Every excluded path, in every language: '/login' becomes '/login', '/es/login', ... */
const localizedExcludedPaths = ({ paths, languages, defaultLanguage }) =>
  localePrefixes(languages, defaultLanguage).flatMap((prefix) =>
    paths.map((path) => `${prefix}${path}`)
  );

/**
 * Whether a page is left out of the sitemap for `excludedPath`. Paths match by segment, so
 * '/apps/csettool' covers '/apps/csettool/[incident_id]/' but '/login' leaves '/login-help/'.
 * Client-only routes ('/cite/new/[id]/') are never listed: they have no content of their own.
 */
const isExcludedFromSitemap = (pagePath, excludedPath) => {
  if (pagePath.includes('[')) {
    return true;
  }

  const base = excludedPath.replace(/\/$/, '');

  return pagePath === base || pagePath.startsWith(`${base}/`);
};

/**
 * robots.txt. Only the production address is open to crawlers: staging and deploy previews are
 * full copies of the site, and crawling them costs bandwidth and duplicates search results.
 */
const withoutTrailingSlash = (url) => String(url).replace(/\/+$/, '');

const robotsTxt = ({ siteUrl, productionSiteUrl, paths, languages, defaultLanguage }) => {
  if (withoutTrailingSlash(siteUrl) !== withoutTrailingSlash(productionSiteUrl)) {
    return [
      `# Not the production site (${productionSiteUrl}).`,
      'User-agent: *',
      'Disallow: /',
      '',
    ].join('\n');
  }

  return [
    '# Pages that need a login, account pages, and pages that only redirect.',
    'User-agent: *',
    ...localizedExcludedPaths({ paths, languages, defaultLanguage }).map(
      (path) => `Disallow: ${path}`
    ),
    '',
    `Sitemap: ${productionSiteUrl}/sitemap-index.xml`,
    '',
  ].join('\n');
};

module.exports = { localizedExcludedPaths, isExcludedFromSitemap, robotsTxt };
