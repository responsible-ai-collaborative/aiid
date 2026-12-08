import React from 'react';
import { Button } from 'flowbite-react';
import { faCopy } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Trans, useTranslation } from 'react-i18next';
import useToastContext, { SEVERITY } from 'hooks/useToast';
import { articleCitation } from 'utils/articleCitation';

// "Cite this article": the recommended citation of the article in its original language, as text
// and as BibTeX, each with a copy button.
export default function ArticleCitation({ article }) {
  const { t } = useTranslation();

  const addToast = useToastContext();

  const { text, bibTex } = articleCitation(article);

  const copy = (value) => {
    navigator.clipboard.writeText(value);
    addToast({ message: t('Copied to clipboard'), severity: SEVERITY.success });
  };

  return (
    <section className="mt-10 max-w-[750px]" data-testid="article-citation">
      <h2 className="text-xl font-semibold">
        <Trans>Cite this article</Trans>
      </h2>
      <p className="mt-2" data-testid="article-citation-text">
        {text}
      </p>
      <pre
        className="mt-3 p-3 text-sm bg-gray-50 border rounded whitespace-pre-wrap"
        data-testid="article-bibtex"
      >
        {bibTex}
      </pre>
      <div className="flex gap-2 mt-3">
        <Button color="gray" size="sm" onClick={() => copy(text)}>
          <FontAwesomeIcon icon={faCopy} className="mr-2" />
          <Trans>Copy citation</Trans>
        </Button>
        <Button color="gray" size="sm" onClick={() => copy(bibTex)}>
          <FontAwesomeIcon icon={faCopy} className="mr-2" />
          <Trans>Copy BibTeX</Trans>
        </Button>
      </div>
    </section>
  );
}
