import React from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_REJECT_PENDING_SUBMISSIONS,
  EDITOR_SET_SUBMITTER_MARK,
  EDITOR_SUBMITTER_QUALITY,
} from '../../graphql/editorConsole';
import Link from 'components/ui/Link';
import { submitterQueueUrl } from 'utils/submissionQueueQuery';
import {
  DataTable,
  EditorSelect,
  Empty,
  Loading,
  PanelHeader,
  PeriodSelect,
  QueryError,
  useEditorAction,
  usePeriod,
} from './common';

const SubmitterQuality = () => {
  const { t } = useTranslation('editor');

  const { days, setDays, period } = usePeriod(90);

  const { data, loading, error, refetch } = useQuery(EDITOR_SUBMITTER_QUALITY, {
    variables: period,
    fetchPolicy: 'cache-and-network',
  });

  const [setMark] = useMutation(EDITOR_SET_SUBMITTER_MARK);

  const [rejectPending] = useMutation(EDITOR_REJECT_PENDING_SUBMISSIONS);

  const { run, running } = useEditorAction();

  const rows = data?.editorSubmitterQuality;

  const id = (row) => `${row.key_type}:${row.key}`;

  const changeMark = async (row, mark) => {
    const done = await run(id(row), () =>
      setMark({ variables: { key_type: row.key_type, key: row.key, mark: mark || null } })
    );

    if (done) await refetch();
  };

  const doReject = async (row) => {
    const reason = window.prompt(
      t(
        'Reject all {{count}} pending submissions from {{name}}? Give the reason the submitter will be told:',
        {
          count: row.pending,
          name: row.name || row.key,
        }
      )
    );

    if (!reason || !reason.trim()) return;

    const done = await run(
      id(row),
      () => rejectPending({ variables: { key_type: row.key_type, key: row.key, reason } }),
      (result) =>
        t('Rejected {{count}} submissions.', {
          count: result.data.editorRejectPendingSubmissions.count,
        })
    );

    if (done) await refetch();
  };

  const rate = (value) =>
    value === null || value === undefined ? '–' : `${Math.round(value * 100)}%`;

  return (
    <div data-cy="panel-submitters">
      <PanelHeader
        title={t('Submitter quality')}
        description={t(
          'How each submitter’s submissions were decided in the period. Pending counts everything still in the queue. Choose a submitter to see their submissions in the review queue. Marks are seen only by editors, next to the submitter in the review queue.'
        )}
      >
        <PeriodSelect days={days} setDays={setDays} />
      </PanelHeader>
      <QueryError error={error} />
      {loading && !rows && <Loading />}
      {rows && rows.length === 0 && <Empty>{t('No submissions in this period.')}</Empty>}
      {rows && rows.length > 0 && (
        <DataTable
          cy="submitters"
          rowKey={id}
          rows={rows}
          columns={[
            {
              key: 'name',
              title: t('Submitter'),
              sortValue: (row) => row.name || row.key,
              render: (row) => (
                <>
                  <Link
                    to={submitterQueueUrl(
                      row.key_type === 'user' ? { account: row.key } : { name: row.name || row.key }
                    )}
                    data-cy="submitter-queue-link"
                  >
                    {row.name || row.key}
                  </Link>
                  {row.key_type === 'name' && (
                    <div className="text-xs text-gray-600">{t('Not logged in')}</div>
                  )}
                </>
              ),
            },
            { key: 'pending', title: t('Pending') },
            { key: 'accepted', title: t('Accepted') },
            { key: 'rejected', title: t('Rejected') },
            {
              key: 'acceptance_rate',
              title: t('Accepted share'),
              render: (row) => rate(row.acceptance_rate),
            },
            { key: 'duplicate_rejections', title: t('Rejected as duplicates') },
            {
              key: 'rejection_reasons',
              title: t('Top rejection reasons'),
              className: 'max-w-xs',
              sortValue: (row) => row.rejection_reasons[0]?.count,
              render: (row) => (
                <ul className="m-0 p-0 list-none text-xs">
                  {row.rejection_reasons.map(({ reason, count }) => (
                    <li key={reason}>
                      {reason} ({count})
                    </li>
                  ))}
                </ul>
              ),
            },
            {
              key: 'mark',
              title: t('Mark'),
              sortValue: (row) => row.mark,
              render: (row) =>
                row.can_mark ? (
                  <div>
                    <EditorSelect
                      sizing="sm"
                      value={row.mark || ''}
                      disabled={!!running}
                      onChange={(e) => changeMark(row, e.target.value)}
                      data-cy="submitter-mark"
                    >
                      <option value="">{t('None')}</option>
                      <option value="trusted">{t('Trusted')}</option>
                      <option value="spam">{t('Spam')}</option>
                    </EditorSelect>
                    {row.mark && row.marked_by_name && (
                      <div className="text-xs text-gray-600">
                        {t('by {{name}}', { name: row.marked_by_name })}
                      </div>
                    )}
                  </div>
                ) : (
                  <Badge color="gray" className="w-fit">
                    {t('Anonymous')}
                  </Badge>
                ),
            },
            {
              key: 'actions',
              title: '',
              render: (row) =>
                row.can_mark &&
                row.pending > 0 && (
                  <Button
                    size="xs"
                    color="failure"
                    disabled={!!running}
                    onClick={() => doReject(row)}
                    data-cy="reject-pending"
                  >
                    {t('Reject pending')}
                  </Button>
                ),
            },
          ]}
        />
      )}
    </div>
  );
};

export default SubmitterQuality;
