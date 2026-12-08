import React from 'react';
import { Trans, useTranslation } from 'react-i18next';
import DateLabel from 'components/ui/DateLabel';
import useArticleTypeLabel from 'components/blog/useArticleTypeLabel';

// The article number, type, and date under an article preview, led by the journal's name where the
// preview appears outside the journal, as on the landing page.
export default function ArticleLine({ articleNumber, articleType, date, showJournal = false }) {
  const { t } = useTranslation();

  const typeLabel = useArticleTypeLabel()(articleType);

  return (
    <p className="text-sm text-muted-gray" data-testid="article-line">
      {showJournal && (
        <>
          <Trans>AI Incident Review</Trans>
          {' · '}
        </>
      )}
      {articleNumber && (
        <>
          {t('Article {{number}}', { number: articleNumber })}
          {' · '}
        </>
      )}
      {typeLabel && (
        <>
          {typeLabel}
          {' · '}
        </>
      )}
      <DateLabel date={new Date(date)} />
    </p>
  );
}
