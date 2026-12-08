import config from '../../config';

export const journalTitle = 'AI Incident Review';

// Author fields are written as "A, B, & C", "A, B, and C", "A and B" or "A & B", sometimes with
// details in parentheses (degrees, email addresses) that do not belong in a citation.
export const splitAuthors = (authors = '') =>
  authors
    .replace(/\s*\([^)]*\)/g, '')
    .split(/\s*,\s*(?:&\s*|and\s+)?|\s+(?:&|and)\s+/)
    .map((name) => name.trim())
    .filter(Boolean);

// Authors that are organizations rather than people, such as "TheCollab Board of Directors".
export const isOrganization = (name) =>
  /\b(Collab\w*|Board|Directors|Team|Institute|Editors|Foundation)\b/.test(name);

const listNames = (names) =>
  names.length <= 2
    ? names.join(' and ')
    : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;

const escapeBibTex = (text) => text.replace(/([&%$#_{}])/g, '\\$1');

/**
 * The recommended citation of an article, as text and as BibTeX.
 *
 * @param {{ title: string, authors: string, date: string, number?: number, doi?: string,
 *   path: string }} article the article in its original language, path without a trailing slash
 */
export function articleCitation({ title, authors, date, number, doi, path }) {
  const names = splitAuthors(authors);

  const year = new Date(date).getUTCFullYear();

  const url = `${config.gatsby.siteUrl}${path}/`;

  const link = doi ? `https://doi.org/${doi}` : url;

  const text = [
    `${listNames(names)} (${year}).`,
    `${title}.`,
    `${journalTitle}${number ? `, Article ${number}` : ''}.`,
    `${config.journal.publisher}.`,
    link,
  ].join(' ');

  const key = number ? `aiir${number}` : `aiir-${path.split('/').pop()}`;

  const fields = [
    [
      'author',
      names.map((name) => (isOrganization(name) ? `{${name}}` : escapeBibTex(name))).join(' and '),
    ],
    ['title', `{${escapeBibTex(title)}}`],
    ['journal', journalTitle],
    ['year', year],
    number && ['note', `Article ${number}`],
    ['publisher', config.journal.publisher],
    config.journal.issn && ['issn', config.journal.issn],
    doi && ['doi', doi],
    ['url', url],
  ].filter(Boolean);

  const bibTex = `@article{${key},\n${fields
    .map(([field, value]) => `  ${field} = {${value}}`)
    .join(',\n')}\n}`;

  return { text, bibTex, names, url };
}
