// Articles of the AI Incident Review keep the number they were given in data/journal-articles.json,
// along with their type and DOI (a title there is only for people reading the file). Articles not
// yet recorded follow the highest recorded number in the order they were published, so recording
// them fixes the numbers they already show. An article counts once however many languages it
// appears in. Articles from the same day are ordered by when they were first published in Prismic,
// then by path.

const journalRecord = require('../../data/journal-articles.json');

const journalPath = '/journal';

const articlePath = (slug) => `${journalPath}/${slug}`;

const articleTypes = ['research', 'commentary', 'roundup', 'news'];

// Dates come as 'YYYY-MM-DD' strings, or as Date objects when MDX front matter leaves them unquoted.
const day = (date) => (date ? new Date(date).toISOString().slice(0, 10) : '');

const compare = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);

const compareArticles = (a, b) =>
  compare(a.date, b.date) || compare(a.firstPublished, b.firstPublished) || compare(a.path, b.path);

/**
 * @param {{ path: string, date: string | Date, firstPublished?: string }[]} articles one entry per
 *   published article and language
 * @param {{ number: number, path: string, type?: string, doi?: string }[]} record
 * @returns {Map<string, { number: number, type: string | null, doi: string | null,
 *   recorded: boolean }>} each article, by path
 */
function catalogArticles(articles, record = journalRecord) {
  const catalog = new Map(
    record.map(({ path, number, type = null, doi = null }) => [
      path,
      { number, type, doi, recorded: true },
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
    catalog.set(article.path, { number: next++, type: null, doi: null, recorded: false });
  }

  return catalog;
}

module.exports = { journalPath, articlePath, articleTypes, catalogArticles, journalRecord };
