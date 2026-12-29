// schema.org structured data (JSON-LD) for search engines. The home page describes the site, the
// organization and the dataset (for Google Dataset Search); each incident page describes its record
// and where it sits on the site. Nodes refer to each other by @id.

const ORGANIZATION = {
  '@type': 'Organization',
  name: 'Responsible AI Collaborative',
  url: 'https://raicollab.org/',
};

const DATASET_DESCRIPTION =
  'The AI Incident Database is dedicated to indexing the collective history of harms or near harms ' +
  'realized in the real world by the deployment of artificial intelligence systems. Like similar ' +
  'databases in aviation and computer security, the AI Incident Database aims to learn from ' +
  'experience so we can prevent or mitigate bad outcomes.';

// The papers the bibliography asks researchers to cite alongside the database
const PAPERS = [
  'McGregor, Sean. "Preventing Repeated Real World AI Failures by Cataloging Incidents: The AI ' +
    'Incident Database." Proceedings of the AAAI Conference on Artificial Intelligence 35, no. 17 ' +
    '(2021): 15458-15463. https://doi.org/10.1609/aaai.v35i17.17817',
  'Paeth, Kevin, Daniel Atherton, Nikiforos Pittaras, Heather Frase, and Sean McGregor. "Lessons ' +
    'for Editors of AI Incidents from the AI Incident Database." Proceedings of the AAAI Conference ' +
    'on Artificial Intelligence 39, no. 28 (2025): 28946-28953. https://doi.org/10.1609/aaai.v39i28.35163',
];

const ids = (siteUrl) => ({
  website: `${siteUrl}/#website`,
  organization: `${siteUrl}/#organization`,
  dataset: `${siteUrl}/#dataset`,
});

const siteGraph = ({ siteUrl }) => {
  const id = ids(siteUrl);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': id.website,
        url: `${siteUrl}/`,
        name: 'AI Incident Database',
        publisher: { '@id': id.organization },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            // Discover reads its search terms from `s`
            urlTemplate: `${siteUrl}/apps/discover/?s={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      { ...ORGANIZATION, '@id': id.organization },
      {
        '@type': 'Dataset',
        '@id': id.dataset,
        name: 'AI Incident Database',
        alternateName: 'AIID',
        description: DATASET_DESCRIPTION,
        url: `${siteUrl}/`,
        sameAs: `${siteUrl}/research/snapshots/`,
        license: 'https://creativecommons.org/licenses/by-sa/4.0/',
        isAccessibleForFree: true,
        creator: { '@id': id.organization },
        publisher: { '@id': id.organization },
        keywords: [
          'AI incidents',
          'artificial intelligence',
          'AI safety',
          'AI harms',
          'algorithmic harms',
        ],
        citation: PAPERS,
      },
    ],
  };
};

// `path` is the page's own path, with its language prefix
const incidentGraph = ({
  siteUrl,
  path,
  language,
  defaultLanguage,
  heading,
  title,
  description,
  date,
  image,
  editors,
  labels,
}) => {
  const id = ids(siteUrl);

  const prefix = language === defaultLanguage ? '' : `/${language}`;

  const url = siteUrl + path;

  // An editor whose user record no longer exists comes through as null
  const names = (editors || [])
    .filter(Boolean)
    .map(({ first_name, last_name }) => [first_name, last_name].filter(Boolean).join(' '))
    .filter(Boolean);

  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${url}#article`,
        headline: heading,
        description,
        url,
        mainEntityOfPage: url,
        inLanguage: language,
        ...(image ? { image } : {}),
        isPartOf: { '@id': id.dataset },
        publisher: { ...ORGANIZATION, '@id': id.organization },
        ...(names.length ? { editor: names.map((name) => ({ '@type': 'Person', name })) } : {}),
        about: {
          '@type': 'Event',
          name: title,
          ...(date ? { startDate: date } : {}),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { name: labels.home, item: `${siteUrl}${prefix}/` },
          { name: labels.incidents, item: `${siteUrl}${prefix}/apps/incidents/` },
          { name: heading, item: url },
        ].map((crumb, index) => ({ '@type': 'ListItem', position: index + 1, ...crumb })),
      },
    ],
  };
};

module.exports = { siteGraph, incidentGraph };
