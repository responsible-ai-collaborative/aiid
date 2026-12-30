import React, { useEffect, useState } from 'react';
import { useLazyQuery, useMutation, useQuery } from '@apollo/client';
import { Badge, Button, Label, TextInput, Textarea } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_INCIDENT_OPERATIONS,
  EDITOR_INCIDENT_REPORTS,
  EDITOR_MERGE_INCIDENTS,
  EDITOR_MERGE_PREVIEW,
  EDITOR_SPLIT_INCIDENT,
  EDITOR_UNDO_INCIDENT_OPERATION,
} from '../../graphql/editorConsole';
import {
  DataTable,
  dateOnly,
  EditorCheckbox,
  Empty,
  IncidentLink,
  QueryError,
  ReportLink,
  useEditorAction,
  useFormatDate,
} from './common';

const useProblemLabels = () => {
  const { t } = useTranslation('editor');

  return {
    same_incident: t('The two incidents are the same'),
    duplicate_missing: t('The duplicate incident does not exist'),
    target_missing: t('The incident to keep does not exist'),
    already_duplicate: t('The duplicate incident is already marked as a duplicate'),
    target_is_duplicate: t('The incident to keep is itself a duplicate'),
  };
};

const useBlockerLabels = () => {
  const { t } = useTranslation('editor');

  return {
    already_undone: t('Already undone'),
    incomplete: t('Did not finish'),
    changed_since: t('Changed since'),
  };
};

const toNumber = (value) => {
  const number = parseInt(value, 10);

  return Number.isFinite(number) ? number : null;
};

const Merge = ({ request, onDone }) => {
  const { t } = useTranslation('editor');

  const problems = useProblemLabels();

  const [duplicate, setDuplicate] = useState('');

  const [target, setTarget] = useState('');

  const [combine, setCombine] = useState(true);

  const [loadPreview, { data, loading, error, variables: previewVariables }] = useLazyQuery(
    EDITOR_MERGE_PREVIEW,
    { fetchPolicy: 'network-only' }
  );

  const [merge] = useMutation(EDITOR_MERGE_INCIDENTS);

  const { run, running } = useEditorAction();

  const preview = data?.editorMergePreview;

  // The preview of the incidents in the boxes is already showing: nothing new to preview.
  const previewShown =
    !!preview &&
    previewVariables?.duplicate_incident_id === toNumber(duplicate) &&
    previewVariables?.true_incident_id === toNumber(target);

  const showPreview = (d, k) => {
    if (d !== null && k !== null)
      loadPreview({ variables: { duplicate_incident_id: d, true_incident_id: k } });
  };

  useEffect(() => {
    if (request) {
      setDuplicate(String(request.duplicate));
      setTarget(String(request.target));
      showPreview(request.duplicate, request.target);
    }
  }, [request]);

  const swap = () => {
    setDuplicate(target);
    setTarget(duplicate);
    showPreview(toNumber(target), toNumber(duplicate));
  };

  const doMerge = async () => {
    const d = toNumber(duplicate);

    const k = toNumber(target);

    if (
      !window.confirm(
        t('Merge incident {{duplicate}} into incident {{target}}?', { duplicate: d, target: k })
      )
    )
      return;

    const result = await run(
      'merge',
      () =>
        merge({
          variables: { duplicate_incident_id: d, true_incident_id: k, combine_entities: combine },
        }),
      t('Merged incident {{duplicate}} into incident {{target}}. It can be undone below.', {
        duplicate: d,
        target: k,
      })
    );

    if (result) {
      showPreview(d, k);
      onDone();
    }
  };

  const fieldLabel = (field) => field.replace(/^Alleged /, '');

  return (
    <section className="mb-8" data-cy="merge-section">
      <h3 className="text-lg font-semibold">{t('Merge two incidents')}</h3>
      <p className="text-sm text-gray-600">
        {t(
          'Moves the reports, classifications and subscriptions of the duplicate into the incident to keep, and makes the duplicate’s page lead to it. Nothing is changed until you merge.'
        )}
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          showPreview(toNumber(duplicate), toNumber(target));
        }}
      >
        <div>
          <Label htmlFor="merge-duplicate">{t('Duplicate incident')}</Label>
          <TextInput
            id="merge-duplicate"
            data-cy="merge-duplicate"
            type="number"
            sizing="sm"
            value={duplicate}
            onChange={(e) => setDuplicate(e.target.value)}
          />
        </div>
        <Button size="xs" color="gray" type="button" onClick={swap} title={t('Swap')}>
          ⇄
        </Button>
        <div>
          <Label htmlFor="merge-target">{t('Incident to keep')}</Label>
          <TextInput
            id="merge-target"
            data-cy="merge-target"
            type="number"
            sizing="sm"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          />
        </div>
        <Button
          size="sm"
          type="submit"
          color="gray"
          disabled={loading || previewShown}
          title={previewShown ? t('This preview is showing') : undefined}
          data-cy="merge-preview-button"
        >
          {t('Preview')}
        </Button>
      </form>
      <QueryError error={error} />
      {preview && (
        <div className="border rounded-lg p-3 mt-3 text-sm" data-cy="merge-preview">
          {preview.problems.length > 0 ? (
            <ul className="text-red-700 m-0" data-cy="merge-problems">
              {preview.problems.map((problem) => (
                <li key={problem}>{problems[problem] || problem}</li>
              ))}
            </ul>
          ) : (
            <>
              <p className="m-0 mb-2">
                <IncidentLink id={preview.duplicate.incident_id} /> {preview.duplicate.title} →{' '}
                <IncidentLink id={preview.target.incident_id} /> {preview.target.title}
              </p>
              <ul className="m-0 mb-3">
                <li>
                  {t('Reports to add')}:{' '}
                  {preview.reports_to_add.length
                    ? preview.reports_to_add.map((n) => (
                        <span key={n} className="mr-1">
                          <ReportLink id={n} />
                        </span>
                      ))
                    : t('none')}
                </li>
                {preview.entities_to_add.map(({ field, entity_ids }) => (
                  <li key={field}>
                    {t('New {{field}}', { field: fieldLabel(field) })}: {entity_ids.join(', ')}
                  </li>
                ))}
                <li>
                  {t('Classifications to move')}:{' '}
                  {preview.classifications_to_move.join(', ') || t('none')}
                </li>
                {preview.classifications_kept.length > 0 && (
                  <li>
                    {t('Left on the duplicate, because the incident to keep already has them')}:{' '}
                    {preview.classifications_kept.join(', ')}
                  </li>
                )}
                <li>
                  {t('Subscriptions to move: {{count}}', { count: preview.subscriptions_to_move })}
                </li>
                <li>
                  {t('Other duplicates to point here: {{count}}', {
                    count: preview.redirects_to_update,
                  })}
                </li>
              </ul>
              {preview.entities_to_add.length > 0 && (
                <div className="flex items-center gap-2 mb-3">
                  <EditorCheckbox
                    id="merge-combine"
                    checked={combine}
                    onChange={(e) => setCombine(e.target.checked)}
                  />
                  <Label htmlFor="merge-combine">
                    {t('Add the duplicate’s entities to the incident to keep')}
                  </Label>
                </div>
              )}
              <Button size="sm" onClick={doMerge} disabled={!!running} data-cy="merge-button">
                {t('Merge')}
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  );
};

const Split = ({ onDone }) => {
  const { t } = useTranslation('editor');

  const [incidentId, setIncidentId] = useState('');

  const [selected, setSelected] = useState([]);

  const [title, setTitle] = useState('');

  const [description, setDescription] = useState('');

  const [date, setDate] = useState('');

  const [loadIncident, { data, loading, error }] = useLazyQuery(EDITOR_INCIDENT_REPORTS, {
    fetchPolicy: 'network-only',
  });

  const [split] = useMutation(EDITOR_SPLIT_INCIDENT);

  const { run, running } = useEditorAction();

  const incident = data?.incident;

  const toggle = (number) =>
    setSelected(
      selected.includes(number) ? selected.filter((n) => n !== number) : [...selected, number]
    );

  const doSplit = async () => {
    const result = await run(
      'split',
      () =>
        split({
          variables: {
            incident_id: incident.incident_id,
            report_numbers: selected,
            title,
            description: description || undefined,
            date: date || undefined,
          },
        }),
      (done) =>
        t('Created incident {{id}}. It can be undone below.', {
          id: done.data.editorSplitIncident.incident_id,
        })
    );

    if (result) {
      setSelected([]);
      setTitle('');
      setDescription('');
      setDate('');
      loadIncident({ variables: { filter: { incident_id: { EQ: incident.incident_id } } } });
      onDone();
    }
  };

  return (
    <section className="mb-8" data-cy="split-section">
      <h3 className="text-lg font-semibold">{t('Split an incident')}</h3>
      <p className="text-sm text-gray-600">
        {t(
          'Moves the chosen reports into a new incident, which starts with the same entities as the original.'
        )}
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const id = toNumber(incidentId);

          if (id !== null) {
            setSelected([]);
            loadIncident({ variables: { filter: { incident_id: { EQ: id } } } });
          }
        }}
      >
        <div>
          <Label htmlFor="split-incident">{t('Incident')}</Label>
          <TextInput
            id="split-incident"
            data-cy="split-incident"
            type="number"
            sizing="sm"
            value={incidentId}
            onChange={(e) => setIncidentId(e.target.value)}
          />
        </div>
        <Button size="sm" type="submit" color="gray" disabled={loading} data-cy="split-load">
          {t('Show reports')}
        </Button>
      </form>
      <QueryError error={error} />
      {data && !incident && <Empty>{t('No such incident.')}</Empty>}
      {incident && (
        <div className="border rounded-lg p-3 mt-3" data-cy="split-form">
          <p className="text-sm m-0 mb-2">
            <IncidentLink id={incident.incident_id} /> {incident.title}
          </p>
          <ul className="list-none p-0 m-0 mb-3 divide-y">
            {incident.reports.map((report) => (
              <li key={report.report_number} className="flex items-start gap-3 py-2 text-sm">
                <EditorCheckbox
                  id={`split-report-${report.report_number}`}
                  data-cy="split-report"
                  className="mt-0.5"
                  checked={selected.includes(report.report_number)}
                  onChange={() => toggle(report.report_number)}
                />
                <Label
                  htmlFor={`split-report-${report.report_number}`}
                  className="font-normal flex-1 min-w-0 cursor-pointer"
                >
                  <span className="block">
                    <ReportLink id={report.report_number} /> {report.title || t('Untitled')}
                  </span>
                  <span className="block text-xs text-gray-600">
                    {[report.source_domain, dateOnly(report.date_published)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </Label>
              </li>
            ))}
          </ul>
          {selected.length > 0 && (
            <div className="grid gap-3 max-w-2xl">
              <div>
                <Label htmlFor="split-title">{t('Title of the new incident')}</Label>
                <TextInput
                  id="split-title"
                  data-cy="split-title"
                  sizing="sm"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="split-description">{t('Description')}</Label>
                <Textarea
                  id="split-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="split-date">
                  {t('Date (the earliest report’s date if left empty)')}
                </Label>
                <TextInput
                  id="split-date"
                  type="date"
                  sizing="sm"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div>
                <Button
                  size="sm"
                  onClick={doSplit}
                  data-cy="split-button"
                  disabled={
                    !!running || !title.trim() || selected.length === incident.reports.length
                  }
                >
                  {t('Move {{count}} reports to a new incident', { count: selected.length })}
                </Button>
                {selected.length === incident.reports.length && (
                  <p className="text-sm text-red-700 mt-1">{t('At least one report must stay.')}</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

const Operations = ({ data, loading, error, refetch }) => {
  const { t } = useTranslation('editor');

  const blockers = useBlockerLabels();

  const formatDate = useFormatDate();

  const [undo] = useMutation(EDITOR_UNDO_INCIDENT_OPERATION);

  const { run, running } = useEditorAction();

  const operations = data?.editorIncidentOperations;

  const doUndo = async (operation) => {
    const message =
      operation.type === 'report_merge'
        ? t(
            'Undo the merge of report {{other}} into report {{id}}? Report {{other}} will be restored.',
            { other: operation.other_report_number, id: operation.report_number }
          )
        : operation.type === 'merge'
        ? t('Undo the merge of incident {{other}} into incident {{id}}?', {
            other: operation.other_incident_id,
            id: operation.incident_id,
          })
        : t(
            'Undo the split of incident {{other}} from incident {{id}}? Incident {{other}} will be deleted.',
            {
              other: operation.other_incident_id,
              id: operation.incident_id,
            }
          );

    if (!window.confirm(message)) return;

    const result = await run(
      operation.operation_id,
      () => undo({ variables: { operation_id: operation.operation_id } }),
      t('Undone.')
    );

    if (result) await refetch();
  };

  return (
    <section data-cy="operations-section">
      <h3 className="text-lg font-semibold">{t('Recent merges and splits')}</h3>
      <p className="text-sm text-gray-600">
        {t(
          'A merge or split can be undone until one of its incidents or reports is changed again.'
        )}
      </p>
      <QueryError error={error} />
      {operations && operations.length === 0 && <Empty>{t('None yet.')}</Empty>}
      {operations && operations.length > 0 && (
        <DataTable
          cy="operations"
          rowKey={(row) => row.operation_id}
          rows={operations}
          columns={[
            {
              key: 'type',
              title: t('Change'),
              sortValue: (row) => row.type,
              render: (row) =>
                row.type === 'report_merge' ? (
                  <span>
                    {t('Merged report')} #{row.other_report_number} →{' '}
                    <ReportLink id={row.report_number} />
                  </span>
                ) : row.type === 'merge' ? (
                  <span>
                    {t('Merged')} <IncidentLink id={row.other_incident_id} /> →{' '}
                    <IncidentLink id={row.incident_id} />
                  </span>
                ) : (
                  <span>
                    {t('Split')} <IncidentLink id={row.other_incident_id} /> {t('from')}{' '}
                    <IncidentLink id={row.incident_id} />
                  </span>
                ),
            },
            {
              key: 'report_numbers',
              title: t('Reports'),
              sortValue: (row) =>
                row.type === 'report_merge' ? row.incident_ids : row.report_numbers,
              render: (row) =>
                row.type === 'report_merge' ? (
                  <span>
                    {t('In incidents')}{' '}
                    {row.incident_ids.map((id) => (
                      <span key={id} className="mr-1">
                        <IncidentLink id={id} />
                      </span>
                    ))}
                  </span>
                ) : (
                  row.report_numbers.join(', ')
                ),
            },
            { key: 'created_by_name', title: t('By') },
            {
              key: 'created_at',
              title: t('When'),
              className: 'whitespace-nowrap',
              render: (row) => formatDate(row.created_at),
            },
            {
              key: 'undo',
              title: '',
              render: (row) =>
                row.undo_blocked_by ? (
                  <Badge color="gray" className="w-fit">
                    {blockers[row.undo_blocked_by] || row.undo_blocked_by}
                  </Badge>
                ) : (
                  <Button
                    size="xs"
                    color="gray"
                    disabled={!!running || loading}
                    onClick={() => doUndo(row)}
                    data-cy="undo-operation"
                  >
                    {t('Undo')}
                  </Button>
                ),
            },
          ]}
        />
      )}
    </section>
  );
};

const MergeSplit = ({ mergeRequest }) => {
  const { t } = useTranslation('editor');

  const operations = useQuery(EDITOR_INCIDENT_OPERATIONS, {
    variables: { limit: 25 },
    fetchPolicy: 'network-only',
  });

  const refresh = () => operations.refetch();

  return (
    <div data-cy="panel-merge-split">
      <h2 className="text-xl font-semibold mb-4">{t('Merge or split incidents')}</h2>
      <Merge request={mergeRequest} onDone={refresh} />
      <Split onDone={refresh} />
      <Operations {...operations} />
    </div>
  );
};

export default MergeSplit;
