// Articles of the AI Incident Review give their own number and type: the Article number and Article
// type fields of a Prismic blog document, or `articleNumber` and `articleType` in an MDX article's
// front matter. One language version is enough; the others share it. An article without a number
// takes the lowest number no other article has, in the order articles were published, and the build
// lists it so the number can be given. An article counts once however many languages it appears in.
// Articles from the same day are ordered by when they were first published in Prismic, then by path.

const journalPath = '/journal';

const articlePath = (slug) => `${journalPath}/${slug}`;

const articleTypes = ['research', 'commentary', 'roundup', 'news'];

// Dates come as 'YYYY-MM-DD' strings, or as Date objects when MDX front matter leaves them unquoted.
const day = (date) => (date ? new Date(date).toISOString().slice(0, 10) : '');

const compare = (a = '', b = '') => (a < b ? -1 : a > b ? 1 : 0);

const compareArticles = (a, b) =>
  compare(a.date, b.date) || compare(a.firstPublished, b.firstPublished) || compare(a.path, b.path);

const given = (value) => value !== null && value !== undefined && value !== '';

/**
 * Each article's earliest language version, the number and type it gives, and the problems that
 * keep a number or type from being used: one that is invalid, one that differs between the
 * article's languages, or a number given to two articles.
 *
 * @param {{ path: string, date: string | Date, firstPublished?: string,
 *   number?: number | string | null, type?: string | null }[]} articles one entry per article and
 *   language
 */
function readArticles(articles) {
  const versions = new Map();

  const problems = [];

  for (const article of articles) {
    const entry = { ...article, date: day(article.date) };

    const known = versions.get(entry.path) ?? { earliest: entry, numbers: [], types: [] };

    if (compareArticles(entry, known.earliest) < 0) known.earliest = entry;

    if (given(entry.number)) {
      const number = Number(entry.number);

      if (Number.isInteger(number) && number > 0) {
        known.numbers = [...new Set([...known.numbers, number])];
      } else {
        problems.push(`${entry.path} has an invalid article number: ${entry.number}`);
      }
    }

    if (given(entry.type)) {
      const type = String(entry.type).trim().toLowerCase();

      if (articleTypes.includes(type)) {
        known.types = [...new Set([...known.types, type])];
      } else {
        problems.push(`${entry.path} has an unknown article type: ${entry.type}`);
      }
    }

    versions.set(entry.path, known);
  }

  const numbers = new Map();

  const types = new Map();

  for (const [path, known] of versions) {
    if (known.numbers.length > 1) {
      problems.push(`${path} gives different article numbers: ${known.numbers.join(', ')}`);
    } else if (known.numbers.length === 1) {
      numbers.set(path, known.numbers[0]);
    }

    if (known.types.length > 1) {
      problems.push(`${path} gives different article types: ${known.types.join(', ')}`);
    } else if (known.types.length === 1) {
      types.set(path, known.types[0]);
    }
  }

  const holders = new Map();

  for (const [path, number] of numbers) {
    holders.set(number, [...(holders.get(number) ?? []), path]);
  }

  for (const [number, paths] of holders) {
    if (paths.length > 1) {
      problems.push(
        `Article number ${number} is given to more than one article: ${paths.join(', ')}`
      );
      paths.forEach((path) => numbers.delete(path));
    }
  }

  return { versions, numbers, types, problems };
}

/**
 * @param {Parameters<typeof readArticles>[0]} articles one entry per published article and language
 * @returns {Map<string, { number: number, type: string | null, numbered: boolean }>} each article,
 *   by path; `numbered` is false for an article shown with a number it doesn't give itself
 */
function catalogArticles(articles) {
  const { versions, numbers, types } = readArticles(articles);

  const catalog = new Map();

  for (const [path, number] of numbers) {
    catalog.set(path, { number, type: types.get(path) ?? null, numbered: true });
  }

  const taken = new Set(numbers.values());

  let next = 1;

  const unnumbered = [...versions.values()]
    .map(({ earliest }) => earliest)
    .filter(({ path }) => !numbers.has(path))
    .sort(compareArticles);

  for (const { path } of unnumbered) {
    while (taken.has(next)) next++;

    taken.add(next);

    catalog.set(path, { number: next, type: types.get(path) ?? null, numbered: false });
  }

  return catalog;
}

/**
 * @param {Parameters<typeof readArticles>[0]} articles one entry per published article and language
 * @returns {string[]} the problems with the numbers and types the articles give
 */
const articleProblems = (articles) => readArticles(articles).problems;

module.exports = { journalPath, articlePath, articleTypes, catalogArticles, articleProblems };
