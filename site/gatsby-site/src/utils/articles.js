// Articles of the AI Incident Review are numbered in the order they were published. An article
// counts once however many languages it appears in, and keeps its number in each of them.
// Articles from the same day are ordered by when they were first published in Prismic, then by path.

const journalPath = '/journal';

const articlePath = (slug) => `${journalPath}/${slug}`;

// Dates come as 'YYYY-MM-DD' strings, or as Date objects when MDX front matter leaves them unquoted.
const day = (date) => (date ? new Date(date).toISOString().slice(0, 10) : '');

const compare = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);

const compareArticles = (a, b) =>
  compare(a.date, b.date) || compare(a.firstPublished, b.firstPublished) || compare(a.path, b.path);

/**
 * @param {{ path: string, date: string | Date, firstPublished?: string }[]} articles one entry per
 *   article and language
 * @returns {Map<string, number>} each article's number, by path
 */
function numberArticles(articles) {
  const earliest = new Map();

  for (const article of articles) {
    const entry = { ...article, date: day(article.date) };

    const known = earliest.get(entry.path);

    if (!known || compareArticles(entry, known) < 0) {
      earliest.set(entry.path, entry);
    }
  }

  return new Map(
    [...earliest.values()].sort(compareArticles).map((article, index) => [article.path, index + 1])
  );
}

module.exports = { journalPath, articlePath, numberArticles };
