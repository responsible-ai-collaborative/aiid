import React, { useEffect, useState } from 'react';
import { useQuery } from '@apollo/client';
import { Badge, Button, TextInput } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import Link from 'components/ui/Link';
import { EDITOR_AUDIT_LOG } from '../../graphql/editorConsole';
import {
  DataTable,
  EditorSelect,
  Empty,
  Loading,
  Pager,
  PanelHeader,
  PeriodSelect,
  QueryError,
  useFormatDate,
  usePeriod,
} from './common';

/**
 * The audit log: every record the API created, changed or deleted, newest first, with who made
 * the change and each field's old and new value. SEE: server/audit.ts
 */

const LIMIT = 50;

/** Where a logged record can be opened, while it exists. */
export const recordPath = (collection, id) => {
  if (!id) return null;

  switch (collection) {
    case 'aiidprod.incidents':
      return `/cite/${id}/`;
    case 'aiidprod.reports':
      return `/reports/${id}/`;
    case 'aiidprod.entities':
      return `/entities/${id}/`;
    case 'aiidprod.submissions':
      return `/apps/submitted/?editSubmission=${id}`;
    default:
      return null;
  }
};

const parse = (value) => {
  if (value === null || value === undefined) return undefined;

  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

const Value = ({ value }) => {
  const { t } = useTranslation('editor');

  const parsed = parse(value);

  if (parsed === undefined) return <span className="text-gray-500">{t('(none)')}</span>;

  // The log keeps that these changed, but not their values. SEE: server/audit.ts
  if (parsed === '[omitted]') return <span className="text-gray-500">{t('(not kept)')}</span>;

  if (parsed === '[redacted]') return <span className="text-gray-500">{t('(hidden)')}</span>;

  const text = typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2);

  if (text.length <= 300) {
    return <pre className="whitespace-pre-wrap break-words text-xs m-0 font-mono">{text}</pre>;
  }

  return (
    <details>
      <summary className="cursor-pointer text-xs">
        <span className="whitespace-pre-wrap break-words font-mono">{text.slice(0, 300)}…</span>{' '}
        {t('Show all')}
      </summary>
      <pre className="whitespace-pre-wrap break-words text-xs m-0 font-mono">{text}</pre>
    </details>
  );
};

const Changes = ({ entry }) => {
  const { t } = useTranslation('editor');

  if (entry.operation === 'bulk') {
    return (
      <div className="text-xs">
        {t('{{count}} records matching', { count: entry.count })}{' '}
        <code className="break-all">{entry.filter}</code>
      </div>
    );
  }

  if (entry.changes.length === 0) return null;

  return (
    <details data-cy="audit-changes">
      <summary className="cursor-pointer text-sm">
        {entry.changes.map((change) => change.field).join(', ')}
      </summary>
      <table className="w-full text-xs mt-2 table-fixed">
        <thead>
          <tr className="text-left text-gray-600">
            <th className="w-1/5 pr-2">{t('Field')}</th>
            <th className="w-2/5 pr-2">{t('Before')}</th>
            <th className="w-2/5">{t('After')}</th>
          </tr>
        </thead>
        <tbody>
          {entry.changes.map((change) => (
            <tr key={change.field} className="border-t align-top" data-cy="audit-change">
              <td className="pr-2 py-1 font-mono break-words">{change.field}</td>
              <td className="pr-2 py-1 bg-red-50">
                <Value value={change.before} />
              </td>
              <td className="py-1 bg-green-50">
                <Value value={change.after} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
};

const EMPTY_FILTERS = { collection: '', operation: '', editor: '', id: '', batch: '' };

const ChangeLog = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const { days, setDays, period } = usePeriod(30);

  const [filters, setFilters] = useState(EMPTY_FILTERS);

  const [idText, setIdText] = useState('');

  const [skip, setSkip] = useState(0);

  const set = (changes) => {
    setFilters((current) => ({ ...current, ...changes }));
    setSkip(0);
  };

  useEffect(() => setIdText(filters.id), [filters.id]);

  const variables = {
    ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value || null])),
    // A batch is one request, so it is shown whatever the period
    ...(filters.batch ? {} : period),
    skip,
    limit: LIMIT,
  };

  const { data, loading, error, refetch } = useQuery(EDITOR_AUDIT_LOG, {
    variables,
    fetchPolicy: 'network-only',
  });

  const log = data?.editorAuditLog;

  const operations = {
    insert: t('Created'),
    update: t('Changed'),
    delete: t('Deleted'),
    bulk: t('Changed many'),
  };

  const editorName = (entry) => {
    if (!entry.editor) return <span className="text-gray-600">{t('Not logged in')}</span>;

    return entry.editor_name || entry.editor;
  };

  return (
    <div data-cy="panel-change-log">
      <PanelHeader
        title={t('Change log')}
        description={t(
          'Every record created, changed or deleted through the website or the API since the log began, with who made the change and each field’s old and new value. A deleted record keeps all its fields.'
        )}
      >
        <Button size="sm" color="gray" onClick={() => refetch()} disabled={loading}>
          {t('Check again')}
        </Button>
      </PanelHeader>
      <div className="flex flex-wrap items-end gap-3 mb-4" data-cy="audit-filters">
        <PeriodSelect
          days={days}
          setDays={(value) => {
            setDays(value);
            setSkip(0);
          }}
          id="audit-period"
        />
        <EditorSelect
          sizing="sm"
          aria-label={t('Collection')}
          data-cy="audit-collection"
          value={filters.collection}
          onChange={(e) => set({ collection: e.target.value })}
        >
          <option value="">{t('All collections')}</option>
          {(log?.collections || []).map((collection) => (
            <option key={collection} value={collection}>
              {collection}
            </option>
          ))}
        </EditorSelect>
        <EditorSelect
          sizing="sm"
          aria-label={t('Change')}
          data-cy="audit-operation"
          value={filters.operation}
          onChange={(e) => set({ operation: e.target.value })}
        >
          <option value="">{t('All changes')}</option>
          {Object.entries(operations).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </EditorSelect>
        <EditorSelect
          sizing="sm"
          aria-label={t('Editor')}
          data-cy="audit-editor"
          value={filters.editor}
          onChange={(e) => set({ editor: e.target.value })}
        >
          <option value="">{t('All editors')}</option>
          <option value="anonymous">{t('Not logged in')}</option>
          {(log?.editors || []).map((editor) => (
            <option key={editor.userId} value={editor.userId}>
              {editor.name || editor.userId}
            </option>
          ))}
        </EditorSelect>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            set({ id: idText.trim() });
          }}
        >
          <TextInput
            sizing="sm"
            aria-label={t('Record ID')}
            placeholder={t('Record ID')}
            data-cy="audit-id"
            value={idText}
            onChange={(e) => setIdText(e.target.value)}
          />
          <Button size="xs" color="gray" type="submit">
            {t('Find')}
          </Button>
        </form>
        {Object.values(filters).some(Boolean) && (
          <Button size="xs" color="light" onClick={() => set(EMPTY_FILTERS)} data-cy="audit-clear">
            {t('Clear filters')}
          </Button>
        )}
      </div>
      {filters.batch && (
        <p className="text-sm" data-cy="audit-batch">
          {t('Showing the changes made by one request.')}
        </p>
      )}
      <QueryError error={error} />
      {loading && !log && <Loading />}
      {log && log.entries.length === 0 && <Empty>{t('No changes match.')}</Empty>}
      {log && log.entries.length > 0 && (
        <>
          <DataTable
            cy="audit-table"
            rowKey={(entry) => entry._id}
            rows={log.entries}
            columns={[
              {
                key: 'at',
                title: t('When'),
                sortable: false,
                render: (entry) => (
                  <>
                    <div className="whitespace-nowrap">{formatDate(entry.at)}</div>
                    <button
                      type="button"
                      className="text-left font-mono text-xs underline decoration-dotted break-all"
                      title={t('Show every change made by this request')}
                      data-cy="audit-batch-filter"
                      onClick={() => set({ ...EMPTY_FILTERS, batch: entry.batch })}
                    >
                      {entry.mutation}
                    </button>
                  </>
                ),
              },
              {
                key: 'editor',
                title: t('Who'),
                sortable: false,
                render: (entry) => (
                  <>
                    <div>{editorName(entry)}</div>
                    {entry.source === 'api_token' && (
                      <Badge color="purple" className="w-fit">
                        {t('API token')}
                      </Badge>
                    )}
                  </>
                ),
              },
              {
                key: 'operation',
                title: t('Change'),
                sortable: false,
                render: (entry) => (
                  <>
                    <Badge
                      color={
                        entry.operation === 'delete'
                          ? 'failure'
                          : entry.operation === 'insert'
                          ? 'success'
                          : 'info'
                      }
                      className="w-fit"
                    >
                      {operations[entry.operation] || entry.operation}
                    </Badge>
                    {entry.failed && (
                      <div className="text-xs text-red-700">{t('The request failed')}</div>
                    )}
                  </>
                ),
              },
              {
                key: 'record',
                title: t('Record'),
                sortable: false,
                className: 'min-w-[14rem]',
                render: (entry) => {
                  const path =
                    entry.operation !== 'delete' && recordPath(entry.collection, entry.id);

                  return (
                    <>
                      <div className="text-xs text-gray-600">{entry.collection}</div>
                      {entry.id && (
                        <button
                          type="button"
                          className="text-left underline decoration-dotted break-all"
                          title={t('Show every change to this record')}
                          data-cy="audit-record-filter"
                          onClick={() =>
                            set({ collection: entry.collection, id: entry.id, batch: '' })
                          }
                        >
                          {entry.id}
                        </button>
                      )}{' '}
                      {path ? <Link to={path}>{entry.title}</Link> : entry.title}
                    </>
                  );
                },
              },
              {
                key: 'changes',
                title: t('Fields'),
                sortable: false,
                className: 'min-w-[16rem]',
                render: (entry) => <Changes entry={entry} />,
              },
            ]}
          />
          <Pager skip={skip} limit={LIMIT} total={log.total} setSkip={setSkip} />
        </>
      )}
    </div>
  );
};

export default ChangeLog;
