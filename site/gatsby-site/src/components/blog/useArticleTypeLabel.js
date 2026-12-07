import { useTranslation } from 'react-i18next';

// Labels for the article types recorded in data/journal-articles.json.
export default function useArticleTypeLabel() {
  const { t } = useTranslation();

  const labels = {
    research: t('Research'),
    commentary: t('Commentary'),
    roundup: t('Roundup'),
    news: t('News'),
  };

  return (type) => labels[type] ?? null;
}
