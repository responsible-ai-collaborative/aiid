import { expect } from '@playwright/test';
import { test } from '../../utils';
import config from '../../config';
import { articleCitation, isOrganization, splitAuthors } from '../../../src/utils/articleCitation';

test.describe('AI Incident Review citations', () => {
  test('Splits the ways author fields are written', async () => {
    expect(splitAuthors('Daniel Atherton')).toEqual(['Daniel Atherton']);
    expect(splitAuthors('Janet Schwartz & Khoa Lam')).toEqual(['Janet Schwartz', 'Khoa Lam']);
    expect(splitAuthors('Sean McGregor and Cesar Varela')).toEqual([
      'Sean McGregor',
      'Cesar Varela',
    ]);
    expect(splitAuthors('Sean McGregor, Kevin Paeth, Khoa Lam')).toEqual([
      'Sean McGregor',
      'Kevin Paeth',
      'Khoa Lam',
    ]);
    expect(splitAuthors('Daniel Atherton, Khoa Lam, Kate Perkins, & Janet Schwartz')).toEqual([
      'Daniel Atherton',
      'Khoa Lam',
      'Kate Perkins',
      'Janet Schwartz',
    ]);
    expect(splitAuthors('Nicholas Broce, Nicholas Olson, and Jason Scott-Hakanson')).toEqual([
      'Nicholas Broce',
      'Nicholas Olson',
      'Jason Scott-Hakanson',
    ]);
    expect(
      splitAuthors('Ann Lee (MSBA ann@example.edu), and Bo Andrews (MSBA bo@example.edu)')
    ).toEqual(['Ann Lee', 'Bo Andrews']);
    expect(splitAuthors('TheCollab Board of Directors')).toEqual(['TheCollab Board of Directors']);
  });

  test('Tells organizations from people', async () => {
    expect(isOrganization('TheCollab Board of Directors')).toBe(true);
    expect(isOrganization('Responsible AI Collaborative')).toBe(true);
    expect(isOrganization('Khoa Lam')).toBe(false);
  });

  test('Formats the citation and BibTeX of an article', async () => {
    const { text, bibTex } = articleCitation({
      title: 'Defining the AI Incident Management & Crisis Prevention Pipeline',
      authors: 'Omer Bilgin, Caio Vieira Machado',
      date: '2026-09-29',
      number: 52,
      path: '/journal/defining-ai-incident-and-crisis-prevention',
    });

    const url = `${config.SITE_URL}/journal/defining-ai-incident-and-crisis-prevention/`;

    expect(text).toBe(
      `Omer Bilgin and Caio Vieira Machado (2026). Defining the AI Incident Management & Crisis Prevention Pipeline. AI Incident Review, Article 52. Responsible AI Collaborative. ${url}`
    );
    expect(bibTex).toBe(
      [
        '@article{aiir52,',
        '  author = {Omer Bilgin and Caio Vieira Machado},',
        '  title = {{Defining the AI Incident Management \\& Crisis Prevention Pipeline}},',
        '  journal = {AI Incident Review},',
        '  year = {2026},',
        '  note = {Article 52},',
        '  publisher = {Responsible AI Collaborative},',
        `  url = {${url}}`,
        '}',
      ].join('\n')
    );
  });

  test('Cites the DOI when there is one and keeps organizations whole', async () => {
    const { text, bibTex } = articleCitation({
      title: 'Researching AI Incidents to Build a Safer Future',
      authors: 'TheCollab Board of Directors',
      date: '2024-02-20',
      number: 27,
      doi: '10.5281/zenodo.1234567',
      path: '/journal/researching-ai-incidents-to-build-a-safer-future',
    });

    expect(text).toMatch(/^TheCollab Board of Directors \(2024\)\. /);
    expect(text).toMatch(/ https:\/\/doi\.org\/10\.5281\/zenodo\.1234567$/);
    expect(bibTex).toContain('  author = {{TheCollab Board of Directors}},');
    expect(bibTex).toContain('  doi = {10.5281/zenodo.1234567},');
  });
});
