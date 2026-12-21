import { useTranslation } from 'react-i18next';

// Labels for the article types articles give (SEE: src/utils/articles.js).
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
