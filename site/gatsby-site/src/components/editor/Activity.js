import React, { useState } from 'react';
import { useQuery } from '@apollo/client';
import { Badge } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_ACTIVITY,
  EDITOR_CHANGES,
  EDITOR_MOST_EDITED_RECORDS,
} from '../../graphql/editorConsole';
import {
  DataTable,
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  PeriodSelect,
  QueryError,
  ReportLink,
  useFormatDate,
  usePeriod,
} from './common';
import Link from 'components/ui/Link';

const RecordLink = ({ row }) =>
  row.collection === 'incidents' ? (
    <IncidentLink id={row.incident_id} />
  ) : row.collection === 'reports' ? (
    <ReportLink id={row.report_number} />
  ) : (
    <Link to="/apps/submitted/">{row.title}</Link>
  );

const recordNumber = (row) => row.incident_id ?? row.report_number ?? row.title;

const HistoryLink = ({ row }) => {
  const { t } = useTranslation('editor');

  if (row.collection === 'incidents') {
    return <Link to={`/incidents/history?incident_id=${row.incident_id}`}>{t('History')}</Link>;
  }

  if (row.collection === 'reports') {
    return <Link to={`/cite/history?report_number=${row.report_number}`}>{t('History')}</Link>;
  }

  return null;
};

const Changes = ({ userId, name, period }) => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { data, loading, error } = useQuery(EDITOR_CHANGES, {
    variables: { userId, ...period, limit: 200 },
  });

  const kinds = {
    edited: t('Edited'),
    created: t('Created'),
    accepted: t('Accepted submission'),
    rejected: t('Rejected submission'),
  };

  const changes = data?.editorChanges;

  return (
    <div className="mt-6" data-cy="editor-changes">
      <h3 className="text-lg font-semibold">
        {t('Changes by {{name}}', { name: name || userId })}
      </h3>
      <QueryError error={error} />
      {loading && <Loading />}
      {changes && changes.length === 0 && <Empty>{t('No changes in this period.')}</Empty>}
      {changes && changes.length > 0 && (
        <DataTable
          cy="editor-changes-table"
          rowKey={(row) =>
            `${row.collection}-${row.incident_id ?? row.report_number ?? row.submission_id}-${
              row.at
            }`
          }
          rows={changes}
          columns={[
            {
              key: 'at',
              title: t('When'),
              className: 'whitespace-nowrap',
              render: (row) => formatDate(row.at),
            },
            { key: 'kind', title: t('Change'), render: (row) => kinds[row.kind] || row.kind },
            {
              key: 'record',
              title: t('Record'),
              sortValue: recordNumber,
              render: (row) => <RecordLink row={row} />,
            },
            {
              key: 'title',
              title: t('Title'),
              render: (row) => (
                <>
                  {row.collection !== 'submissions' && row.title}
                  {row.detail && <div className="text-xs text-gray-600">{row.detail}</div>}
                </>
              ),
            },
            { key: 'history', title: '', render: (row) => <HistoryLink row={row} /> },
          ]}
        />
      )}
    </div>
  );
};

export const EditorActivity = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { days, setDays, period } = usePeriod(30);

  const [selected, setSelected] = useState(null);

  const { data, loading, error } = useQuery(EDITOR_ACTIVITY, {
    variables: period,
    fetchPolicy: 'cache-and-network',
  });

  const rows = data?.editorActivity;

  return (
    <div data-cy="panel-activity">
      <PanelHeader
        title={t('Editor activity')}
        description={t(
          'What each person changed in the period, from the incident and report history and the review queue. Choose a row to see the changes.'
        )}
      >
        <PeriodSelect days={days} setDays={setDays} />
      </PanelHeader>
      <QueryError error={error} />
      {loading && !rows && <Loading />}
      {rows && rows.length === 0 && <Empty>{t('No changes in this period.')}</Empty>}
      {rows && rows.length > 0 && (
        <DataTable
          cy="activity"
          rowKey={(row) => row.userId}
          rows={rows}
          selectedKey={selected?.userId}
          onRowClick={(row) => setSelected(row)}
          columns={[
            {
              key: 'name',
              title: t('Person'),
              sortValue: (row) => row.name || row.userId,
              render: (row) => (
                <>
                  {row.name || row.userId}
                  {!row.roles.includes('incident_editor') && !row.roles.includes('admin') && (
                    <Badge color="gray" className="w-fit mt-1">
                      {t('Not an editor')}
                    </Badge>
                  )}
                </>
              ),
            },
            { key: 'incident_edits', title: t('Incident edits') },
            { key: 'report_edits', title: t('Report edits') },
            { key: 'incidents_created', title: t('Incidents created') },
            { key: 'submissions_accepted', title: t('Submissions accepted') },
            { key: 'submissions_rejected', title: t('Submissions rejected') },
            {
              key: 'last_active',
              title: t('Last active'),
              className: 'whitespace-nowrap',
              render: (row) => formatDate(row.last_active),
            },
          ]}
        />
      )}
      {selected && <Changes userId={selected.userId} name={selected.name} period={period} />}
      <p className="text-xs text-gray-600 mt-4">
        {t(
          'Acceptances before this console was added are not counted: their history does not say who accepted them.'
        )}
      </p>
    </div>
  );
};

const useFieldLabels = () => {
  const { t } = useTranslation('editor');

  return {
    title: t('title'),
    description: t('description'),
    date: t('date'),
    text: t('text'),
    url: t('address'),
    authors: t('authors'),
    date_published: t('publication date'),
    language: t('language'),
    image_url: t('image'),
    tags: t('tags'),
    is_incident_report: t('issue or incident report'),
    reports: t('reports'),
    editor_notes: t('editor notes'),
    editor_similar_incidents: t('similar incidents'),
    editor_dissimilar_incidents: t('dissimilar incidents'),
    'Alleged deployer of AI system': t('deployers'),
    'Alleged developer of AI system': t('developers'),
    'Alleged harmed or nearly harmed parties': t('harmed parties'),
    implicated_systems: t('implicated systems'),
  };
};

export const MostEditedRecords = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const fields = useFieldLabels();

  const { days, setDays, period } = usePeriod(30);

  const { data, loading, error } = useQuery(EDITOR_MOST_EDITED_RECORDS, {
    variables: { ...period, limit: 50 },
    fetchPolicy: 'cache-and-network',
  });

  const rows = data?.editorMostEditedRecords;

  return (
    <div data-cy="panel-most-edited">
      <PanelHeader
        title={t('Most-edited records')}
        description={t(
          'The incidents and reports saved most often in the period. “Changed back” counts values that were changed and then returned to what they were, a sign of editors disagreeing.'
        )}
      >
        <PeriodSelect days={days} setDays={setDays} />
      </PanelHeader>
      <QueryError error={error} />
      {loading && !rows && <Loading />}
      {rows && rows.length === 0 && <Empty>{t('No edits in this period.')}</Empty>}
      {rows && rows.length > 0 && (
        <DataTable
          cy="most-edited"
          rowKey={(row) => `${row.collection}-${row.incident_id ?? row.report_number}`}
          rows={rows}
          columns={[
            {
              key: 'record',
              title: t('Record'),
              sortValue: recordNumber,
              render: (row) => <RecordLink row={row} />,
            },
            { key: 'title', title: t('Title') },
            { key: 'edits', title: t('Edits') },
            {
              key: 'editors',
              title: t('Editors'),
              sortValue: (row) => row.editors.length,
              render: (row) => row.editors.map((e) => e.name || e.userId).join(', '),
            },
            {
              key: 'back_and_forth',
              title: t('Changed back'),
              sortValue: (row) =>
                row.back_and_forth.reduce((sum, { count }) => sum + count, 0) || null,
              render: (row) => (
                <div className="flex flex-wrap gap-1">
                  {row.back_and_forth.map(({ field, count }) => (
                    <Badge key={field} color="info" className="w-fit">
                      {fields[field] || field} ×{count}
                    </Badge>
                  ))}
                </div>
              ),
            },
            {
              key: 'last_edited',
              title: t('Last edited'),
              className: 'whitespace-nowrap',
              render: (row) => formatDate(row.last_edited),
            },
            { key: 'history', title: '', render: (row) => <HistoryLink row={row} /> },
          ]}
        />
      )}
    </div>
  );
};
