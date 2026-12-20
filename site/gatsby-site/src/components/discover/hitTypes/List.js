import React from 'react';
import Actions from '../Actions';
import { HeaderTitle } from './shared';
import { hitText, hitTitle } from 'utils/discover';
import TranslationBadge from 'components/i18n/TranslationBadge';
import ReportCard from 'components/reports/ReportCard';

export default function List({ item, toggleFilterByIncidentId, viewType }) {
  const actions = <Actions toggleFilterByIncidentId={toggleFilterByIncidentId} item={item} />;

  // A copy: the hit belongs to InstantSearch's cached results, which other views render too
  const shown = { ...item, title: hitTitle(item, viewType), text: hitText(item, viewType) };

  const reportTitle = (
    <div className="flex justify-between w-full">
      <div className="w-[80%]">
        <HeaderTitle item={shown} viewType={viewType} className="text-xl hover:text-blue-500" />
      </div>
      {shown.is_translated && (
        <div className="pl-2 pt-1 w-[20%] flex justify-end">
          <TranslationBadge originalLanguage={shown.language} />
        </div>
      )}
    </div>
  );

  return <ReportCard item={shown} actions={actions} reportTitle={reportTitle} />;
}
