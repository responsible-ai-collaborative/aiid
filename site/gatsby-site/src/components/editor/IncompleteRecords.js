import React, { useState } from 'react';
import { useQuery } from '@apollo/client';
import { Badge, Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_INCOMPLETE_INCIDENTS,
  EDITOR_INCOMPLETE_REPORTS,
} from '../../graphql/editorConsole';
import {
  DataTable,
  EditIncidentLink,
  EditReportLink,
  Empty,
  GapBadges,
  IncidentLink,
  Loading,
  PanelHeader,
  Pager,
  QueryError,
  ReportLink,
} from './common';

const LIMIT = 50;

const useIncidentGapLabels = () => {
  const { t } = useTranslation('editor');

  return {
    description: t('No description'),
    deployer: t('No deployer'),
    developer: t('No developer'),
    harmed: t('No harmed parties'),
    date: t('No date'),
    image: t('No image'),
    single_report: t('One report'),
    classifications: t('No classifications'),
    todo: t('Editor notes say to do'),
  };
};

const useReportGapLabels = () => {
  const { t } = useTranslation('editor');

  return {
    image: t('No image'),
    text: t('No text'),
    date_published: t('No publication date'),
    language: t('No language'),
    authors: t('No authors'),
  };
};

/** One button per gap, with how many records have it; the chosen ones filter the list. */
const GapFilter = ({ counts, labels, selected, setSelected }) => {
  const toggle = (gap) =>
    setSelected(selected.includes(gap) ? selected.filter((g) => g !== gap) : [...selected, gap]);

  return (
    <div className="flex flex-wrap gap-2 mb-4" data-cy="gap-filter">
      {counts.map(({ gap, count }) => (
        <Button
          key={gap}
          size="xs"
          color={selected.includes(gap) ? 'dark' : 'light'}
          onClick={() => toggle(gap)}
          data-cy={`gap-${gap}`}
        >
          {labels[gap] || gap}
          <Badge color="gray" className="ml-2">
            {count}
          </Badge>
        </Button>
      ))}
    </div>
  );
};

export const IncompleteIncidents = () => {
  const { t } = useTranslation('editor');

  const labels = useIncidentGapLabels();

  const [gaps, setGaps] = useState([]);

  const [skip, setSkip] = useState(0);

  const { data, loading, error } = useQuery(EDITOR_INCOMPLETE_INCIDENTS, {
    variables: { gaps, skip, limit: LIMIT },
    fetchPolicy: 'cache-and-network',
  });

  const result = data?.editorIncompleteIncidents;

  const setSelected = (selected) => {
    setGaps(selected);
    setSkip(0);
  };

  return (
    <div data-cy="panel-incomplete-incidents">
      <PanelHeader
        title={t('Incomplete incidents')}
        description={t(
          'Incidents missing information, newest first. Choose gaps to see only the incidents that have all of them.'
        )}
      />
      {result && (
        <GapFilter
          counts={result.counts}
          labels={labels}
          selected={gaps}
          setSelected={setSelected}
        />
      )}
      <QueryError error={error} />
      {loading && !result && <Loading />}
      {result && result.incidents.length === 0 && (
        <Empty>{t('No incidents have these gaps.')}</Empty>
      )}
      {result && result.incidents.length > 0 && (
        <>
          <p className="text-sm mb-2">{t('{{count}} incidents', { count: result.total })}</p>
          <DataTable
            cy="incomplete-incidents"
            rowKey={(row) => row.incident_id}
            rows={result.incidents}
            columns={[
              {
                key: 'incident_id',
                title: t('Incident'),
                render: (row) => <IncidentLink id={row.incident_id} />,
              },
              { key: 'title', title: t('Title') },
              { key: 'date', title: t('Date'), className: 'whitespace-nowrap' },
              { key: 'report_count', title: t('Reports') },
              {
                key: 'gaps',
                title: t('Missing'),
                render: (row) => <GapBadges gaps={row.gaps} labels={labels} />,
              },
              {
                key: 'edit',
                title: '',
                render: (row) => <EditIncidentLink id={row.incident_id} />,
              },
            ]}
          />
          <Pager skip={skip} limit={LIMIT} total={result.total} setSkip={setSkip} />
        </>
      )}
    </div>
  );
};

/** Loads each image in the browser, the only place that can tell whether it shows. */
const checkImages = (reports) =>
  Promise.all(
    reports
      .filter((report) => report.image_url)
      .map(
        (report) =>
          new Promise((resolve) => {
            const image = new Image();

            const done = (ok) => resolve([report.report_number, ok]);

            const timer = setTimeout(() => done(false), 15000);

            image.onload = () => {
              clearTimeout(timer);
              done(image.naturalWidth > 0);
            };
            image.onerror = () => {
              clearTimeout(timer);
              done(false);
            };
            image.src = report.image_url;
          })
      )
  ).then((results) => Object.fromEntries(results));

export const IncompleteReports = () => {
  const { t } = useTranslation('editor');

  const labels = useReportGapLabels();

  const [gaps, setGaps] = useState([]);

  const [skip, setSkip] = useState(0);

  const [imageResults, setImageResults] = useState({});

  const [checking, setChecking] = useState(false);

  const { data, loading, error } = useQuery(EDITOR_INCOMPLETE_REPORTS, {
    variables: { gaps, skip, limit: LIMIT },
    fetchPolicy: 'cache-and-network',
  });

  const result = data?.editorIncompleteReports;

  const setSelected = (selected) => {
    setGaps(selected);
    setSkip(0);
  };

  const runImageCheck = async () => {
    setChecking(true);

    const results = await checkImages(result.reports);

    setImageResults((previous) => ({ ...previous, ...results }));

    setChecking(false);
  };

  const imageStatus = (report) => {
    if (!report.image_url) return null;

    if (!(report.report_number in imageResults)) return null;

    return imageResults[report.report_number] ? (
      <Badge color="success" className="w-fit">
        {t('Image shows')}
      </Badge>
    ) : (
      <Badge color="failure" className="w-fit" data-cy="broken-image">
        {t('Image broken')}
      </Badge>
    );
  };

  return (
    <div data-cy="panel-incomplete-reports">
      <PanelHeader
        title={t('Incomplete reports')}
        description={t(
          'Reports missing information, newest first. Broken images can only be found by loading them: use “Check images” to test the reports on this page.'
        )}
      >
        {result && result.reports.length > 0 && (
          <Button
            size="sm"
            color="light"
            onClick={runImageCheck}
            disabled={checking}
            data-cy="check-images"
          >
            {checking ? t('Checking...') : t('Check images')}
          </Button>
        )}
      </PanelHeader>
      {result && (
        <GapFilter
          counts={result.counts}
          labels={labels}
          selected={gaps}
          setSelected={setSelected}
        />
      )}
      <QueryError error={error} />
      {loading && !result && <Loading />}
      {result && result.reports.length === 0 && <Empty>{t('No reports have these gaps.')}</Empty>}
      {result && result.reports.length > 0 && (
        <>
          <p className="text-sm mb-2">{t('{{count}} reports', { count: result.total })}</p>
          <DataTable
            cy="incomplete-reports"
            rowKey={(row) => row.report_number}
            rows={result.reports}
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
                        {row.url}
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
                key: 'gaps',
                title: t('Missing'),
                render: (row) => (
                  <div className="flex flex-wrap gap-1">
                    <GapBadges gaps={row.gaps} labels={labels} />
                    {imageStatus(row)}
                  </div>
                ),
              },
              {
                key: 'edit',
                title: '',
                render: (row) => <EditReportLink id={row.report_number} />,
              },
            ]}
          />
          <Pager skip={skip} limit={LIMIT} total={result.total} setSkip={setSkip} />
        </>
      )}
    </div>
  );
};
