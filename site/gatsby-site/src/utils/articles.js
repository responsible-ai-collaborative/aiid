// Articles of the AI Incident Review keep the number they were given in data/journal-articles.json,
// along with their type (a title there is only for people reading the file). Articles not yet
// recorded follow the highest recorded number in the order they were published, so recording them
// fixes the numbers they already show. An article counts once however many languages it appears
// in. Articles from the same day are ordered by when they were first published in Prismic, then by
// path.
//
// DOIs are kept on the articles themselves: the DOI field of a Prismic blog document, or `doi` in
// an MDX article's front matter. One language version is enough; the others share it.

const journalRecord = require('../../data/journal-articles.json');

const journalPath = '/journal';

const articlePath = (slug) => `${journalPath}/${slug}`;

const articleTypes = ['research', 'commentary', 'roundup', 'news'];

// Dates come as 'YYYY-MM-DD' strings, or as Date objects when MDX front matter leaves them unquoted.
const day = (date) => (date ? new Date(date).toISOString().slice(0, 10) : '');

const compare = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);

const compareArticles = (a, b) =>
  compare(a.date, b.date) || compare(a.firstPublished, b.firstPublished) || compare(a.path, b.path);

// A DOI as entered, which may be written as a doi.org link or with "doi:" in front.
const normalizeDoi = (doi) =>
  (doi ?? '').trim().replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '') || null;

const isDoi = (doi) => /^10\.\d{4,9}\/\S+$/.test(doi);

/**
 * The DOIs given on the articles, by path, and the problems that keep a DOI off the site: one that
 * is malformed, an article whose languages give different DOIs, or a DOI given for two articles.
 *
 * @param {{ path: string, doi?: string | null }[]} articles one entry per article and language
 * @returns {{ dois: Map<string, string>, problems: string[] }}
 */
function articleDois(articles) {
  const given = new Map();

  const problems = [];

  for (const { path, doi: entered } of articles) {
    const doi = normalizeDoi(entered);

    if (!doi) continue;

    if (!isDoi(doi)) {
      problems.push(`${path} has a malformed DOI: ${entered}`);
    } else {
      // DOIs are case-insensitive, and Crossref suggests showing them in lower case
      given.set(path, [...new Set([...(given.get(path) ?? []), doi.toLowerCase()])]);
    }
  }

  const dois = new Map();

  const paths = new Map();

  for (const [path, found] of given) {
    if (found.length > 1) {
      problems.push(`${path} has different DOIs in different languages: ${found.join(', ')}`);
    } else {
      dois.set(path, found[0]);
      paths.set(found[0], [...(paths.get(found[0]) ?? []), path]);
    }
  }

  for (const [doi, shared] of paths) {
    if (shared.length > 1) {
      problems.push(`${doi} is given for more than one article: ${shared.join(', ')}`);
      shared.forEach((path) => dois.delete(path));
    }
  }

  return { dois, problems };
}

/**
 * @param {{ path: string, date: string | Date, firstPublished?: string, doi?: string | null }[]}
 *   articles one entry per published article and language
 * @param {{ number: number, path: string, type?: string }[]} record
 * @returns {Map<string, { number: number, type: string | null, doi: string | null,
 *   recorded: boolean }>} each article, by path
 */
function catalogArticles(articles, record = journalRecord) {
  const { dois } = articleDois(articles);

  const catalog = new Map(
    record.map(({ path, number, type = null }) => [
      path,
      { number, type, doi: dois.get(path) ?? null, recorded: true },
    ])
  );

  const earliest = new Map();

  for (const article of articles) {
    const entry = { ...article, date: day(article.date) };

    const known = earliest.get(entry.path);

    if (!catalog.has(entry.path) && (!known || compareArticles(entry, known) < 0)) {
      earliest.set(entry.path, entry);
    }
  }

  let next = Math.max(0, ...record.map(({ number }) => number)) + 1;

  for (const article of [...earliest.values()].sort(compareArticles)) {
    catalog.set(article.path, {
      number: next++,
      type: null,
      doi: dois.get(article.path) ?? null,
      recorded: false,
    });
  }

  return catalog;
}

module.exports = {
  journalPath,
  articlePath,
  articleTypes,
  articleDois,
  catalogArticles,
  journalRecord,
};
