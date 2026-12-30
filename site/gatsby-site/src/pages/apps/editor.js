import React, { useEffect, useState } from 'react';
import { Spinner } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import { useUserContext } from 'contexts/UserContext';
import HeadContent from 'components/HeadContent';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';
import { IncompleteIncidents, IncompleteReports } from 'components/editor/IncompleteRecords';
import IntegrityChecks from 'components/editor/IntegrityChecks';
import DuplicateCandidates from 'components/editor/DuplicateCandidates';
import MergeSplit from 'components/editor/MergeSplit';
import { EditorActivity, MostEditedRecords } from 'components/editor/Activity';
import SubmitterQuality from 'components/editor/SubmitterQuality';
import WhatsLive from 'components/editor/WhatsLive';
import FlaggedContent from 'components/editor/FlaggedContent';
import GenerativeCovers from 'components/editor/GenerativeCovers';
import ReviewInbox from 'components/editor/ReviewInbox';
import ChangeLog from 'components/editor/ChangeLog';
import TranslationStatus from 'components/editor/TranslationStatus';

/**
 * The editor console: insights and actions across the database, for incident editors.
 * Every panel loads from the API when opened (SEE: server/fields/editorConsole.ts); nothing
 * here is part of the site's static data.
 */

const PANELS = [
  'inbox',
  'incomplete-incidents',
  'incomplete-reports',
  'flagged',
  'generative-covers',
  'integrity',
  'duplicates',
  'merge-split',
  'change-log',
  'activity',
  'most-edited',
  'submitters',
  'translations',
  'whats-live',
];

const panelFromLocation = (location) => {
  const panel = new URLSearchParams(location?.search || '').get('panel');

  return PANELS.includes(panel) ? panel : PANELS[0];
};

const EditorConsolePage = ({ location }) => {
  const { t } = useTranslation('editor');

  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  const { isRole, loading: loadingAuth } = useUserContext();

  const [panel, setPanel] = useState(() => panelFromLocation(location));

  const [mergeRequest, setMergeRequest] = useState(null);

  useEffect(() => {
    setPanel(panelFromLocation(location));
  }, [location?.search]);

  const open = (next) => {
    setPanel(next);

    // Kept in the address so a panel can be linked to and survives a reload.
    const url = new URL(window.location.href);

    url.searchParams.set('panel', next);

    window.history.replaceState(window.history.state, '', url.toString());
  };

  const labels = {
    inbox: t('Review inbox'),
    'incomplete-incidents': t('Incomplete incidents'),
    'incomplete-reports': t('Incomplete reports'),
    flagged: t('Flagged content'),
    'generative-covers': t('Generative Covers'),
    integrity: t('Data integrity'),
    duplicates: t('Possible duplicates'),
    'merge-split': t('Merge or split'),
    'change-log': t('Change log'),
    activity: t('Editor activity'),
    'most-edited': t('Most-edited records'),
    submitters: t('Submitter quality'),
    translations: t('Translation status'),
    'whats-live': t('What’s live'),
  };

  // Checked before the role, so a logged-out visitor is told to log in rather than that
  // they lack a role they could not yet hold. SEE: server/apiAccess.ts
  if (!apiAccessLoading && !hasApiAccess) {
    return <ApiLoginRequired />;
  }

  if (apiAccessLoading || loadingAuth) {
    return <Spinner />;
  }

  if (!isRole('incident_editor')) {
    return <div data-cy="editor-not-allowed">{t('This page is for incident editors.')}</div>;
  }

  const onMerge = (request) => {
    setMergeRequest({ ...request, at: Date.now() });
    open('merge-split');
  };

  return (
    <div className="w-full" data-cy="editor-console">
      <h1 className="text-2xl font-bold mb-4">{t('Editor console')}</h1>
      <nav className="flex flex-wrap gap-2 mb-6 border-b pb-3" aria-label={t('Panels')}>
        {PANELS.map((id) => (
          <button
            key={id}
            type="button"
            onClick={() => open(id)}
            data-cy={`editor-tab-${id}`}
            aria-current={panel === id ? 'page' : undefined}
            className={`px-3 py-1.5 rounded-lg text-sm font-medium border ${
              panel === id
                ? 'bg-blue-700 border-blue-700 text-white'
                : 'bg-white border-gray-200 text-gray-900 hover:bg-gray-100 hover:text-blue-700'
            }`}
          >
            {labels[id]}
          </button>
        ))}
      </nav>
      {panel === 'inbox' && <ReviewInbox />}
      {panel === 'incomplete-incidents' && <IncompleteIncidents />}
      {panel === 'incomplete-reports' && <IncompleteReports />}
      {panel === 'flagged' && <FlaggedContent />}
      {panel === 'generative-covers' && <GenerativeCovers />}
      {panel === 'integrity' && <IntegrityChecks />}
      {panel === 'duplicates' && <DuplicateCandidates onMerge={onMerge} />}
      {panel === 'merge-split' && <MergeSplit mergeRequest={mergeRequest} />}
      {panel === 'change-log' && <ChangeLog />}
      {panel === 'activity' && <EditorActivity />}
      {panel === 'most-edited' && <MostEditedRecords />}
      {panel === 'submitters' && <SubmitterQuality />}
      {panel === 'translations' && <TranslationStatus />}
      {panel === 'whats-live' && <WhatsLive />}
    </div>
  );
};

export const Head = (props) => {
  const {
    location: { pathname },
  } = props;

  const { t } = useTranslation('editor');

  return (
    <HeadContent
      path={pathname}
      metaTitle={t('Editor console')}
      metaDescription={t('Insights and actions for incident editors.')}
    />
  );
};

export default EditorConsolePage;
