import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { LocalizedLink } from 'plugins/gatsby-theme-i18n';
import DateLabel from 'components/ui/DateLabel';
import useArticleTypeLabel from 'components/blog/useArticleTypeLabel';

// The head of an AI Incident Review article: the journal, article number and type, the title, the
// authors, and the publication date and DOI. Children (sharing and translation links) sit beside
// the date.
export default function ArticleHeader({
  title,
  authors,
  articleNumber,
  articleType,
  doi,
  date,
  children,
}) {
  const { t } = useTranslation();

  const typeLabel = useArticleTypeLabel()(articleType);

  return (
    <>
      <div className="titleWrapper">
        <div className="text-lg">
          <LocalizedLink to="/journal">
            <Trans>AI Incident Review</Trans>
          </LocalizedLink>
          {articleNumber && (
            <span className="text-muted-gray" data-testid="article-number">
              {' · '}
              {t('Article {{number}}', { number: articleNumber })}
            </span>
          )}
          {typeLabel && (
            <span className="text-muted-gray" data-testid="article-type">
              {' · '}
              {typeLabel}
            </span>
          )}
        </div>
        <h1>{title}</h1>
        <p className="text-lg mt-2 mb-0" data-testid="article-authors">
          {authors}
        </p>
      </div>
      <div className="flex items-center gap-2 mb-6 -mt-1 flex-wrap">
        {children}
        <span className="text-muted-gray" data-testid="article-date">
          <Trans>
            Published <DateLabel date={new Date(date)} />
          </Trans>
        </span>
        {doi && (
          // Shown as the full link, as Crossref requires (SEE: https://www.crossref.org/display-guidelines/)
          <span className="text-muted-gray" data-testid="article-doi">
            {'· '}
            <a href={`https://doi.org/${doi}`}>https://doi.org/{doi}</a>
          </span>
        )}
      </div>
    </>
  );
}
