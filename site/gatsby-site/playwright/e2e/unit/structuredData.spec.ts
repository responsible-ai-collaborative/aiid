import { expect } from '@playwright/test';
import { incidentGraph, siteGraph } from '../../../src/utils/structuredData';
import { test } from '../../utils';

const siteUrl = 'https://example.org';

test.describe('Structured data', () => {
  test('Should describe the site, organization and dataset, linked by id', async () => {
    const { '@graph': graph } = siteGraph({ siteUrl });

    const [website, organization, dataset] = graph;

    expect(graph.map((node) => node['@type'])).toEqual(['WebSite', 'Organization', 'Dataset']);
    expect(website.publisher['@id']).toBe(organization['@id']);
    expect(dataset.creator['@id']).toBe(organization['@id']);
    expect(dataset.description.length).toBeGreaterThanOrEqual(50);
    expect(dataset.license).toBe('https://creativecommons.org/licenses/by-sa/4.0/');
    expect(website.potentialAction.target.urlTemplate).toBe(
      'https://example.org/apps/discover/?s={search_term_string}'
    );
  });

  test('Should describe an incident in its language, with breadcrumbs', async () => {
    const { '@graph': graph } = incidentGraph({
      siteUrl,
      path: '/es/cite/7/',
      language: 'es',
      defaultLanguage: 'en',
      heading: 'Incidente 7: Título',
      title: 'Título',
      description: 'Descripción',
      date: '2020-01-02',
      editors: [
        { first_name: 'Ada', last_name: 'Lovelace' },
        { first_name: '', last_name: '' },
      ],
      labels: { home: 'AI Incident Database', incidents: 'Incidentes' },
    });

    const [article, breadcrumbs] = graph;

    expect(article).toMatchObject({
      '@type': 'Article',
      headline: 'Incidente 7: Título',
      url: 'https://example.org/es/cite/7/',
      inLanguage: 'es',
      isPartOf: { '@id': 'https://example.org/#dataset' },
      editor: [{ '@type': 'Person', name: 'Ada Lovelace' }],
      about: { '@type': 'Event', name: 'Título', startDate: '2020-01-02' },
    });
    expect(article.image).toBeUndefined();

    expect(breadcrumbs.itemListElement).toEqual([
      {
        '@type': 'ListItem',
        position: 1,
        name: 'AI Incident Database',
        item: 'https://example.org/es/',
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Incidentes',
        item: 'https://example.org/es/apps/incidents/',
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: 'Incidente 7: Título',
        item: 'https://example.org/es/cite/7/',
      },
    ]);
  });

  test('Should skip editors whose user records no longer exist', async () => {
    const graph = (editors) =>
      incidentGraph({
        siteUrl,
        path: '/cite/72/',
        language: 'en',
        defaultLanguage: 'en',
        heading: 'Incident 72: Title',
        title: 'Title',
        editors,
        labels: { home: 'AI Incident Database', incidents: 'Incidents' },
      })['@graph'][0];

    expect(graph([null, { first_name: 'Ada', last_name: 'Lovelace' }]).editor).toEqual([
      { '@type': 'Person', name: 'Ada Lovelace' },
    ]);
    expect(graph([null]).editor).toBeUndefined();
    expect(graph(null).editor).toBeUndefined();
  });
});
