import React from 'react';
import { useTranslation } from 'react-i18next';
import config from '../../config';
import { incidentGraph } from '../utils/structuredData';
import StructuredData from './StructuredData';

// Structured data for an incident page. The language comes from the path, because the page's
// Head renders outside the locale context.
export default function IncidentStructuredData({ path: pathname, ...incident }) {
  const { t } = useTranslation();

  // Pages are built at '/cite/1/', but the browser may have been sent to '/cite/1'
  const path = pathname.endsWith('/') ? pathname : `${pathname}/`;

  const { availableLanguages, defaultLanguage } = config.i18n;

  const language =
    availableLanguages.find((code) => code !== defaultLanguage && path.startsWith(`/${code}/`)) ||
    defaultLanguage;

  const data = incidentGraph({
    siteUrl: config.gatsby.siteUrl,
    path,
    language,
    defaultLanguage,
    labels: { home: 'AI Incident Database', incidents: t('Incidents') },
    ...incident,
  });

  return <StructuredData data={data} />;
}
