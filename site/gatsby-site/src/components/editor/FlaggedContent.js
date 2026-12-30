import React from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_CLEAR_REPORT_FLAG,
  EDITOR_FLAGGED_CONTENT,
  EDITOR_RESOLVE_SIMILARITY_FLAG,
} from '../../graphql/editorConsole';
import {
  DataTable,
  EditReportLink,
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  QueryError,
  ReportLink,
  useEditorAction,
  useFormatDate,
} from './common';

/**
 * What readers flagged: reports, from the Flag button on a report, and similar incidents, from
 * the "not related" flag on an incident page's similar incidents.
 * SEE: server/editorConsole/flagged.ts
 */
const FlaggedContent = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { data, loading, error, refetch } = useQuery(EDITOR_FLAGGED_CONTENT, {
    fetchPolicy: 'network-only',
  });

  const [clearFlag] = useMutation(EDITOR_CLEAR_REPORT_FLAG);

  const [resolve] = useMutation(EDITOR_RESOLVE_SIMILARITY_FLAG);

  const { run, running } = useEditorAction();

  const flagged = data?.editorFlaggedContent;

  const doClear = async (row) => {
    const done = await run(
      `report-${row.report_number}`,
      () => clearFlag({ variables: { report_number: row.report_number } }),
      t('Cleared the flag on report {{number}}.', { number: row.report_number })
    );

    if (done) await refetch();
  };

  const doResolve = async (row, dissimilar) => {
    const done = await run(
      `similar-${row.incident_id}-${row.other_incident_id}`,
      () =>
        resolve({
          variables: {
            incident_id: row.incident_id,
            other_incident_id: row.other_incident_id,
            dissimilar,
          },
        }),
      dissimilar
        ? t('Incident {{other}} is no longer listed as similar to incident {{id}}.', {
            other: row.other_incident_id,
            id: row.incident_id,
          })
        : t('Dropped the flag. Incident {{other}} stays similar to incident {{id}}.', {
            other: row.other_incident_id,
            id: row.incident_id,
          })
    );

    if (done) await refetch();
  };

  return (
    <div data-cy="panel-flagged">
      <PanelHeader
        title={t('Flagged content')}
        description={t(
          'Reports readers flagged, and similar incidents readers flagged as not similar. Resolving a flag saves the report or incident with its history.'
        )}
      >
        <Button size="sm" color="gray" onClick={() => refetch()} disabled={loading}>
          {t('Check again')}
        </Button>
      </PanelHeader>
      <QueryError error={error} />
      {loading && !flagged && <Loading />}
      {flagged && (
        <>
          <section className="mb-8" data-cy="flagged-reports">
            <h3 className="text-lg font-semibold">
              {t('Flagged reports ({{count}})', { count: flagged.reports.length })}
            </h3>
            <p className="text-sm text-gray-600">
              {t(
                'Readers flag a report they think is wrong or doesn’t belong in its incident. Fix the report if needed, then clear its flag.'
              )}
            </p>
            {flagged.reports.length === 0 ? (
              <Empty>{t('No flagged reports.')}</Empty>
            ) : (
              <DataTable
                cy="flagged-reports-table"
                rowKey={(row) => row.report_number}
                rows={flagged.reports}
                columns={[
                  {
                    key: 'report_number',
                    title: t('Report'),
                    render: (row) => <ReportLink id={row.report_number} />,
                  },
                  {
                    key: 'title',
                    title: t('Title'),
                    render: (row) => (
                      <>
                        <div>{row.title}</div>
                        {row.url && (
                          <a
                            href={row.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs break-all"
                          >
                            {row.source_domain || row.url}
                          </a>
                        )}
                      </>
                    ),
                  },
                  {
                    key: 'incident_ids',
                    title: t('Incidents'),
                    render: (row) => (
                      <div className="flex flex-wrap gap-1">
                        {row.incident_ids.map((id) => (
                          <IncidentLink key={id} id={id} />
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'date_modified',
                    title: t('Last changed'),
                    className: 'whitespace-nowrap',
                    render: (row) => formatDate(row.date_modified),
                  },
                  {
                    key: 'actions',
                    title: '',
                    render: (row) => (
                      <div className="flex items-center gap-3">
                        <EditReportLink id={row.report_number} />
                        <Button
                          size="xs"
                          color="gray"
                          disabled={!!running}
                          onClick={() => doClear(row)}
                          data-cy="clear-report-flag"
                        >
                          {t('Clear flag')}
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </section>
          <section data-cy="flagged-similarity">
            <h3 className="text-lg font-semibold">
              {t('Similar incidents flagged as not similar ({{count}})', {
                count: flagged.similarity.length,
              })}
            </h3>
            <p className="text-sm text-gray-600">
              {t(
                '“Not similar” agrees with the reader and takes the incident off the similar incidents; “Keep as similar” drops the flag.'
              )}
            </p>
            {flagged.similarity.length === 0 ? (
              <Empty>{t('No flagged similar incidents.')}</Empty>
            ) : (
              <DataTable
                cy="flagged-similarity-table"
                rowKey={(row) => `${row.incident_id}-${row.other_incident_id}`}
                rows={flagged.similarity}
                columns={[
                  {
                    key: 'incident_id',
                    title: t('Incident'),
                    render: (row) => (
                      <>
                        <IncidentLink id={row.incident_id} /> {row.title}
                      </>
                    ),
                  },
                  {
                    key: 'other_incident_id',
                    title: t('Flagged as not similar'),
                    render: (row) => (
                      <>
                        <IncidentLink id={row.other_incident_id} /> {row.other_title}
                      </>
                    ),
                  },
                  {
                    key: 'actions',
                    title: '',
                    render: (row) => (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="xs"
                          disabled={!!running}
                          onClick={() => doResolve(row, true)}
                          data-cy="flag-not-similar"
                        >
                          {t('Not similar')}
                        </Button>
                        <Button
                          size="xs"
                          color="gray"
                          disabled={!!running}
                          onClick={() => doResolve(row, false)}
                          data-cy="flag-keep-similar"
                        >
                          {t('Keep as similar')}
                        </Button>
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default FlaggedContent;
