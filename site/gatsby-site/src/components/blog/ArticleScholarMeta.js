import React from 'react';
import config from '../../../config';
import { articleCitation, isOrganization, journalTitle } from 'utils/articleCitation';

// Bibliographic metadata of an article for Google Scholar and reference managers (citation_* tags)
// and for search engines (schema.org ScholarlyArticle). Given only for articles in the words of
// their authors, not for machine translations.
export default function ArticleScholarMeta({ article, language }) {
  const { names, url } = articleCitation(article);

  const date = new Date(article.date).toISOString().slice(0, 10);

  const scholarlyArticle = {
    '@context': 'https://schema.org',
    '@type': 'ScholarlyArticle',
    headline: article.title,
    author: names.map((name) => ({
      '@type': isOrganization(name) ? 'Organization' : 'Person',
      name,
    })),
    datePublished: date,
    inLanguage: language,
    url,
    ...(article.doi && { identifier: `https://doi.org/${article.doi}` }),
    isPartOf: {
      '@type': 'Periodical',
      name: journalTitle,
      ...(config.journal.issn && { issn: config.journal.issn }),
      publisher: { '@type': 'Organization', name: config.journal.publisher },
    },
  };

  return (
    <>
      <meta name="citation_title" content={article.title} />
      {names.map((name) => (
        <meta key={name} name="citation_author" content={name} />
      ))}
      <meta name="citation_publication_date" content={date.replace(/-/g, '/')} />
      <meta name="citation_journal_title" content={journalTitle} />
      <meta name="citation_publisher" content={config.journal.publisher} />
      {config.journal.issn && <meta name="citation_issn" content={config.journal.issn} />}
      {article.doi && <meta name="citation_doi" content={article.doi} />}
      <meta name="citation_language" content={language} />
      <meta name="citation_fulltext_html_url" content={url} />
      <meta property="article:published_time" content={date} />
      <script type="application/ld+json">{JSON.stringify(scholarlyArticle)}</script>
    </>
  );
}
