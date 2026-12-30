import React from 'react';
import { graphql, useStaticQuery } from 'gatsby';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_SITE_BUILD_STATUS,
  EDITOR_SITE_CHANGES,
  EDITOR_TRIGGER_SITE_BUILD,
} from '../../graphql/editorConsole';
import {
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  QueryError,
  ReportLink,
  useEditorAction,
  useFormatDate,
} from './common';
import Link from 'components/ui/Link';
import useToastContext, { SEVERITY } from 'hooks/useToast';

const BuildStatus = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { data, loading, error, refetch } = useQuery(EDITOR_SITE_BUILD_STATUS, {
    fetchPolicy: 'network-only',
  });

  const [trigger] = useMutation(EDITOR_TRIGGER_SITE_BUILD);

  const { run, running } = useEditorAction();

  const addToast = useToastContext();

  const status = data?.editorSiteBuildStatus;

  const names = { staging: t('Staging'), production: t('Production') };

  const start = async (environment) => {
    if (
      !window.confirm(t('Start a {{environment}} build now?', { environment: names[environment] }))
    )
      return;

    const result = await run(environment, () => trigger({ variables: { environment } }));

    if (result) {
      const { ok, message } = result.data.editorTriggerSiteBuild;

      addToast({
        message: ok
          ? t('The build was started.')
          : message === 'already_running'
          ? t('A build is already running.')
          : message,
        severity: ok ? SEVERITY.success : SEVERITY.warning,
      });
      await refetch();
    }
  };

  const outcome = (run) => {
    if (!run) return null;

    if (run.status !== 'completed') {
      return <Badge color="info">{t('Running')}</Badge>;
    }

    return run.conclusion === 'success' ? (
      <Badge color="success">{t('Succeeded')}</Badge>
    ) : (
      <Badge color="failure">{t('Failed')}</Badge>
    );
  };

  return (
    <section className="mb-8" data-cy="build-status">
      <h3 className="text-lg font-semibold">{t('Builds')}</h3>
      <p className="text-sm font-semibold text-red-700" data-cy="build-permission-notice">
        {t('Do not click “Start build” without permission.')}
      </p>
      <QueryError error={error} />
      {loading && !status && <Loading />}
      {status && !status.configured && (
        <Empty>{t('Build status cannot be shown: the site is not set up to reach GitHub.')}</Empty>
      )}
      {status && status.configured && (
        <div className="flex flex-wrap gap-4">
          {status.workflows.map((workflow) => (
            <div
              key={workflow.environment}
              className="border rounded-lg p-3 min-w-[260px] flex-1"
              data-cy={`build-${workflow.environment}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {names[workflow.environment] || workflow.environment}
                </span>
                {outcome(workflow.last_run)}
              </div>
              {workflow.error && (
                <p className="text-sm text-red-700">{t('Could not reach GitHub.')}</p>
              )}
              {workflow.last_run && (
                <p className="text-sm m-0 mt-2">
                  {t('Last build started {{when}}', {
                    when: formatDate(workflow.last_run.started_at),
                  })}
                  {workflow.last_run.url && (
                    <>
                      {' · '}
                      <a href={workflow.last_run.url} target="_blank" rel="noreferrer">
                        {t('Details')}
                      </a>
                    </>
                  )}
                </p>
              )}
              <p className="text-sm m-0 mt-1">
                {workflow.next_scheduled
                  ? t('Next scheduled build {{when}}', {
                      when: formatDate(workflow.next_scheduled),
                    })
                  : t('No scheduled builds')}
              </p>
              <Button
                size="xs"
                className="mt-3"
                disabled={!!running || workflow.in_progress}
                onClick={() => start(workflow.environment)}
                data-cy={`start-build-${workflow.environment}`}
              >
                {workflow.in_progress ? t('Build running') : t('Start build')}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};

const editorNames = (editors) => editors.map((editor) => editor.name || editor.userId).join(', ');

const SiteChanges = ({ since }) => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { data, loading, error } = useQuery(EDITOR_SITE_CHANGES, {
    variables: { since },
    fetchPolicy: 'network-only',
  });

  const changes = data?.editorSiteChanges;

  const none =
    changes && !changes.incidents.length && !changes.reports.length && !changes.entities.length;

  const status = (row) =>
    row.created ? (
      <Badge color="success" className="w-fit inline-flex">
        {t('New')}
      </Badge>
    ) : (
      <Badge color="gray" className="w-fit inline-flex">
        {t('{{count}} saves', { count: row.saves })}
      </Badge>
    );

  return (
    <section data-cy="site-changes">
      <h3 className="text-lg font-semibold">{t('Saved since this site was built')}</h3>
      <p className="text-sm text-gray-600">
        {t(
          'This site was built {{when}}. These changes are in the database but not yet on these pages; they appear after the next build.',
          { when: formatDate(since) }
        )}
      </p>
      <QueryError error={error} />
      {loading && !changes && <Loading />}
      {none && <Empty>{t('Nothing has changed since this site was built.')}</Empty>}
      {changes && changes.incidents.length > 0 && (
        <>
          <h4 className="font-semibold mt-4">
            {t('Incidents ({{count}})', { count: changes.incidents.length })}
          </h4>
          <ul className="text-sm" data-cy="changed-incidents">
            {changes.incidents.map((row) => (
              <li key={row.incident_id} className="mb-1">
                <IncidentLink id={row.incident_id} /> {row.title} {status(row)}{' '}
                <span className="text-gray-600">{editorNames(row.editors)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {changes && changes.reports.length > 0 && (
        <>
          <h4 className="font-semibold mt-4">
            {t('Reports ({{count}})', { count: changes.reports.length })}
          </h4>
          <ul className="text-sm" data-cy="changed-reports">
            {changes.reports.map((row) => (
              <li key={row.report_number} className="mb-1">
                <ReportLink id={row.report_number} /> {row.title} {status(row)}{' '}
                <span className="text-gray-600">{editorNames(row.editors)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {changes && changes.entities.length > 0 && (
        <>
          <h4 className="font-semibold mt-4">
            {t('Entities ({{count}})', { count: changes.entities.length })}
          </h4>
          <ul className="text-sm" data-cy="changed-entities">
            {changes.entities.map((row) => (
              <li key={row.entity_id} className="mb-1">
                <Link to={`/entities/${row.entity_id}/`}>{row.name || row.entity_id}</Link>{' '}
                {row.created && (
                  <Badge color="success" className="w-fit inline-flex">
                    {t('New')}
                  </Badge>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {changes && changes.pages.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm">
            {t('Pages the next build will change ({{count}})', { count: changes.pages.length })}
          </summary>
          <ul className="text-sm mt-2">
            {changes.pages.map((page) => (
              <li key={page}>
                <code>{page}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
};

const WhatsLive = () => {
  const { t } = useTranslation('editor');

  const {
    site: { buildTime },
  } = useStaticQuery(graphql`
    query EditorConsoleBuildTime {
      site {
        buildTime
      }
    }
  `);

  return (
    <div data-cy="panel-whats-live">
      <PanelHeader
        title={t('What’s live')}
        description={t('The state of the site builds, and what the next build will publish.')}
      />
      <BuildStatus />
      <SiteChanges since={buildTime} />
    </div>
  );
};

export default WhatsLive;
