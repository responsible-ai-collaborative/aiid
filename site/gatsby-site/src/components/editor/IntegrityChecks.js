import React, { useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_INTEGRITY_CHECKS,
  EDITOR_REPAIR_INTEGRITY_ISSUE,
} from '../../graphql/editorConsole';
import {
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  QueryError,
  ReportLink,
  useEditorAction,
} from './common';

const useCheckText = () => {
  const { t } = useTranslation('editor');

  return {
    orphaned_report: {
      title: t('Reports in no incident'),
      description: t(
        'Reports that are not issue reports but belong to no incident. Relink puts one back in the incident its history last shows it in.'
      ),
    },
    missing_report: {
      title: t('Incidents listing missing reports'),
      description: t('Incidents whose report list includes report numbers that do not exist.'),
    },
    missing_entity: {
      title: t('Missing entities'),
      description: t('Entity ids used by incidents that have no entity record.'),
    },
    missing_classification_target: {
      title: t('Classifications of missing records'),
      description: t('Classifications that point at incidents or reports that do not exist.'),
    },
    unmerged_duplicate: {
      title: t('Unfinished duplicates'),
      description: t(
        'Incidents marked as duplicates whose reports were not all moved, that point at another duplicate, or that point at an incident that does not exist.'
      ),
    },
    epoch_mismatch: {
      title: t('Report dates out of step'),
      description: t(
        'Reports whose numeric dates, used for sorting and searching, do not match their publication or submission date.'
      ),
    },
    orphaned_translation: {
      title: t('Translations of missing records'),
      description: t('Translations of incidents or reports that do not exist.'),
    },
    missing_similar_incident: {
      title: t('Similar incidents that do not exist'),
      description: t('Incidents listing similar incidents that do not exist.'),
    },
  };
};

const useActionLabels = () => {
  const { t } = useTranslation('editor');

  return {
    relink: t('Relink'),
    issue_report: t('Make issue report'),
    remove: t('Remove'),
    create: t('Create entity'),
    retarget: t('Point at final incident'),
    link: t('Move reports'),
    recompute: t('Recompute'),
    delete: t('Delete'),
  };
};

const useDetailLabels = () => {
  const { t } = useTranslation('editor');

  return {
    target_missing: t('Points at an incident that does not exist'),
    cycle: t('Duplicates point at each other'),
    chain: t('Points at another duplicate'),
    reports_not_moved: t('Reports not moved'),
  };
};

const ItemSummary = ({ check, item }) => {
  const { t } = useTranslation('editor');

  const details = useDetailLabels();

  const incidents = item.incident_ids || (item.incident_id ? [item.incident_id] : []);

  const reports = item.report_numbers || (item.report_number ? [item.report_number] : []);

  const links = (ids, Component) => (
    <span className="inline-flex flex-wrap gap-1">
      {ids.map((id) => (
        <Component key={id} id={id} />
      ))}
    </span>
  );

  switch (check) {
    case 'orphaned_report':
      return (
        <span>
          <ReportLink id={item.report_number} /> {item.detail}
          {item.suggested_incident_id && (
            <span className="text-gray-600">
              {' '}
              ({t('last in')} <IncidentLink id={item.suggested_incident_id} />)
            </span>
          )}
        </span>
      );
    case 'missing_report':
      return (
        <span>
          <IncidentLink id={item.incident_id} />: {t('reports')} {reports.join(', ')}
        </span>
      );
    case 'missing_entity':
      return (
        <span>
          <code>{item.entity_id}</code> {t('in')} {links(incidents, IncidentLink)}
        </span>
      );
    case 'missing_classification_target':
      return (
        <span>
          {item.detail}:{' '}
          {incidents.length > 0 && (
            <>
              {t('incidents')} {incidents.join(', ')}{' '}
            </>
          )}
          {reports.length > 0 && (
            <>
              {t('reports')} {reports.join(', ')}
            </>
          )}
        </span>
      );
    case 'unmerged_duplicate':
      return (
        <span>
          <IncidentLink id={item.incident_id} /> →{' '}
          {item.suggested_incident_id ? <IncidentLink id={item.suggested_incident_id} /> : '?'}{' '}
          <span className="text-gray-600">{details[item.detail] || item.detail}</span>
          {item.detail === 'reports_not_moved' && reports.length > 0 && (
            <>: {links(reports, ReportLink)}</>
          )}
        </span>
      );
    case 'epoch_mismatch':
      return (
        <span>
          <ReportLink id={item.report_number} />{' '}
          <span className="text-gray-600">{item.detail}</span>
        </span>
      );
    case 'orphaned_translation':
      return (
        <span>
          <code>{item.key}</code> <span className="text-gray-600">{item.detail}</span>
        </span>
      );
    case 'missing_similar_incident':
      return (
        <span>
          <IncidentLink id={item.incident_id} />: {incidents.join(', ')}
        </span>
      );
    default:
      return <code>{item.key}</code>;
  }
};

const Check = ({ check, refetch }) => {
  const { t } = useTranslation('editor');

  const text = useCheckText()[check.check] || { title: check.check };

  const actionLabels = useActionLabels();

  const [open, setOpen] = useState(false);

  const [repair] = useMutation(EDITOR_REPAIR_INTEGRITY_ISSUE);

  const { run, running } = useEditorAction();

  // "Repair all" applies each problem's first action; when that deletes records, say so.
  const deletesAll =
    check.items.length > 0 && check.items.every((item) => item.actions[0] === 'delete');

  const doRepair = async (key, action) => {
    if (
      key === '*' &&
      !window.confirm(
        deletesAll
          ? t('Delete all {{count}} of these records?', { count: check.count })
          : t('Repair all {{count}} problems of this kind?', { count: check.count })
      )
    ) {
      return;
    }

    const result = await run(`${key}:${action || ''}`, () =>
      repair({ variables: { check: check.check, key, action } })
    );

    if (result) {
      await refetch();
    }
  };

  return (
    <div className="border rounded-lg mb-3" data-cy={`integrity-${check.check}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 p-3">
        <button
          className="text-left flex-1"
          onClick={() => setOpen(!open)}
          disabled={check.count === 0}
        >
          <div className="flex items-center gap-2">
            <Badge color={check.count ? 'failure' : 'success'} data-cy="integrity-count">
              {check.count}
            </Badge>
            <span className="font-semibold">{text.title}</span>
          </div>
          {text.description && <p className="text-sm text-gray-600 m-0 mt-1">{text.description}</p>}
        </button>
        {check.repair_all && check.count > 0 && (
          <Button
            size="xs"
            color={deletesAll ? 'failure' : 'info'}
            onClick={() => doRepair('*')}
            disabled={!!running}
            data-cy="repair-all"
          >
            {deletesAll ? t('Delete all') : t('Repair all')}
          </Button>
        )}
      </div>
      {open && check.items.length > 0 && (
        <ul className="border-t m-0 p-0 list-none">
          {check.items.map((item) => (
            <li
              key={item.key}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b last:border-b-0 text-sm"
              data-cy="integrity-item"
            >
              <ItemSummary check={check.check} item={item} />
              <div className="flex gap-2">
                {item.actions.map((action) => (
                  <Button
                    key={action}
                    size="xs"
                    color={action === 'delete' ? 'failure' : 'gray'}
                    disabled={!!running}
                    onClick={() => doRepair(item.key, action)}
                    data-cy={`repair-${action}`}
                  >
                    {actionLabels[action] || action}
                  </Button>
                ))}
                {item.actions.length === 0 && (
                  <span className="text-gray-500">{t('Fix by hand')}</span>
                )}
              </div>
            </li>
          ))}
          {check.count > check.items.length && (
            <li className="px-3 py-2 text-sm text-gray-600">
              {t('Showing the first {{shown}} of {{count}}.', {
                shown: check.items.length,
                count: check.count,
              })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

const IntegrityChecks = () => {
  const { t } = useTranslation('editor');

  const { data, loading, error, refetch } = useQuery(EDITOR_INTEGRITY_CHECKS, {
    fetchPolicy: 'network-only',
  });

  const checks = data?.editorIntegrityChecks;

  const problems = checks?.reduce((sum, check) => sum + check.count, 0);

  return (
    <div data-cy="panel-integrity">
      <PanelHeader
        title={t('Data integrity')}
        description={t(
          'Problems in how records point at each other. Every repair saves the changed incident or report with its history, so it can be seen in the history pages.'
        )}
      >
        <Button size="sm" color="gray" onClick={() => refetch()} disabled={loading}>
          {t('Check again')}
        </Button>
      </PanelHeader>
      <QueryError error={error} />
      {loading && !checks && <Loading />}
      {checks && problems === 0 && <Empty>{t('No problems found.')}</Empty>}
      {checks && checks.map((check) => <Check key={check.check} check={check} refetch={refetch} />)}
    </div>
  );
};

export default IntegrityChecks;
