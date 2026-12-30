import React, { useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button, TextInput } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_DISMISS_DUPLICATE_CANDIDATE,
  EDITOR_DUPLICATE_CANDIDATES,
} from '../../graphql/editorConsole';
import {
  EditorSelect,
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  Pager,
  QueryError,
  ReportLink,
  useEditorAction,
} from './common';
import ReportMergeModal from './ReportMergeModal';

const LIMIT = 25;

const useReasonLabels = () => {
  const { t } = useTranslation('editor');

  return {
    similar_text: t('Similar text'),
    shared_url: t('Reports with the same address'),
    same_date_entities: t('Same date, deployers and harmed parties'),
    same_url: t('Same address'),
    same_title: t('Same title'),
  };
};

const Side = ({ kind, record }) => {
  const { t } = useTranslation('editor');

  if (kind === 'incidents') {
    return (
      <div className="flex-1 min-w-[220px]">
        <div className="font-semibold">
          <IncidentLink id={record.incident_id} /> {record.title}
        </div>
        <div className="text-xs text-gray-600">
          {record.date} · {t('{{count}} reports', { count: record.report_numbers?.length || 0 })}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-[220px]">
      <div className="font-semibold">
        <ReportLink id={record.report_number} /> {record.title}
      </div>
      <div className="text-xs text-gray-600 break-all">
        {record.date} · {record.url}
      </div>
      <div className="text-xs">
        {t('In incidents')}{' '}
        {(record.incident_ids || []).map((id) => (
          <span key={id} className="mr-1">
            <IncidentLink id={id} />
          </span>
        ))}
      </div>
    </div>
  );
};

const DuplicateCandidates = ({ onMerge }) => {
  const { t } = useTranslation('editor');

  const reasons = useReasonLabels();

  const [kind, setKind] = useState('incidents');

  const [threshold, setThreshold] = useState(0.95);

  const [thresholdInput, setThresholdInput] = useState('0.95');

  const [skip, setSkip] = useState(0);

  // The pair of reports being compared, as `{ a, b }` report numbers.
  const [comparing, setComparing] = useState(null);

  const { data, loading, error, refetch } = useQuery(EDITOR_DUPLICATE_CANDIDATES, {
    variables: {
      kind,
      threshold: kind === 'incidents' ? threshold : undefined,
      skip,
      limit: LIMIT,
    },
    fetchPolicy: 'cache-and-network',
  });

  const [dismiss] = useMutation(EDITOR_DISMISS_DUPLICATE_CANDIDATE);

  const { run, running } = useEditorAction();

  const result = data?.editorDuplicateCandidates;

  const id = (record) => (kind === 'incidents' ? record.incident_id : record.report_number);

  const doDismiss = async (candidate) => {
    const done = await run(candidate.key, () =>
      dismiss({ variables: { kind, a: id(candidate.a), b: id(candidate.b) } })
    );

    if (done) await refetch();
  };

  return (
    <div data-cy="panel-duplicates">
      <PanelHeader
        title={t('Possible duplicates')}
        description={t(
          'Pairs of records that may be the same. “Compare…” shows two reports side by side to merge them; “Not duplicates” hides a pair for every editor; incident pairs already marked as not similar are left out.'
        )}
      >
        <EditorSelect
          sizing="sm"
          value={kind}
          data-cy="duplicate-kind"
          onChange={(e) => {
            setKind(e.target.value);
            setSkip(0);
          }}
        >
          <option value="incidents">{t('Incidents')}</option>
          <option value="reports">{t('Reports')}</option>
        </EditorSelect>
        {kind === 'incidents' && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const value = parseFloat(thresholdInput);

              if (value > 0 && value <= 1) {
                setThreshold(value);
                setSkip(0);
              }
            }}
          >
            <label htmlFor="duplicate-threshold" className="text-sm whitespace-nowrap">
              {t('Text similarity at least')}
            </label>
            <TextInput
              id="duplicate-threshold"
              sizing="sm"
              type="number"
              step="0.01"
              min="0.5"
              max="1"
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              className="w-24"
            />
            <Button size="xs" type="submit" color="gray">
              {t('Apply')}
            </Button>
          </form>
        )}
      </PanelHeader>
      <QueryError error={error} />
      {loading && !result && <Loading />}
      {result && result.candidates.length === 0 && (
        <Empty>{t('No possible duplicates found.')}</Empty>
      )}
      {result && result.candidates.length > 0 && (
        <>
          <p className="text-sm mb-2">{t('{{count}} pairs', { count: result.total })}</p>
          {result.candidates.map((candidate) => (
            <div
              key={candidate.key}
              className="border rounded-lg p-3 mb-3"
              data-cy="duplicate-candidate"
            >
              <div className="flex flex-wrap gap-2 mb-2">
                {candidate.reasons.map((reason) => (
                  <Badge key={reason} color="info" className="w-fit">
                    {reasons[reason] || reason}
                    {reason === 'similar_text' &&
                      candidate.similarity != null &&
                      ` ${Math.round(candidate.similarity * 100)}%`}
                  </Badge>
                ))}
              </div>
              <div className="flex flex-wrap gap-4">
                <Side kind={kind} record={candidate.a} />
                <Side kind={kind} record={candidate.b} />
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {kind === 'incidents' && (
                  <Button
                    size="xs"
                    data-cy="merge-candidate"
                    onClick={() =>
                      // The newer incident is usually the duplicate; it can be swapped before merging.
                      onMerge({
                        duplicate: candidate.b.incident_id,
                        target: candidate.a.incident_id,
                      })
                    }
                  >
                    {t('Merge…')}
                  </Button>
                )}
                {kind === 'reports' && (
                  <Button
                    size="xs"
                    data-cy="compare-candidate"
                    onClick={() =>
                      setComparing({ a: candidate.a.report_number, b: candidate.b.report_number })
                    }
                  >
                    {t('Compare…')}
                  </Button>
                )}
                <Button
                  size="xs"
                  color="gray"
                  disabled={!!running}
                  onClick={() => doDismiss(candidate)}
                  data-cy="dismiss-candidate"
                >
                  {t('Not duplicates')}
                </Button>
              </div>
            </div>
          ))}
          <Pager skip={skip} limit={LIMIT} total={result.total} setSkip={setSkip} />
        </>
      )}
      <ReportMergeModal
        pair={comparing}
        onClose={() => setComparing(null)}
        onMerged={async () => {
          setComparing(null);
          await refetch();
        }}
      />
    </div>
  );
};

export default DuplicateCandidates;
