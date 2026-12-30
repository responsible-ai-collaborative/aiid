import React, { useMemo, useState } from 'react';
import { Badge, Button, Checkbox, Radio, Select, Spinner } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import { useLocalization } from 'plugins/gatsby-theme-i18n';
import Link from 'components/ui/Link';
import useToastContext, { SEVERITY } from 'hooks/useToast';

/** Shared pieces of the editor console panels. SEE: src/pages/apps/editor.js */

export const PERIODS = [7, 30, 90, 365];

/** The last `days` days, through the end of today, as the API's `from` and `to`. */
export const periodFor = (days, now = new Date()) => {
  const to = new Date(now);

  to.setHours(24, 0, 0, 0);

  const from = new Date(to);

  from.setDate(from.getDate() - days);

  return { from: from.toISOString(), to: to.toISOString() };
};

export const usePeriod = (initialDays = 30) => {
  const [days, setDays] = useState(initialDays);

  const period = useMemo(() => periodFor(days), [days]);

  return { days, setDays, period };
};

/**
 * Flowbite's select sizes pad every side alike, so a select sized to its text puts the text under
 * the arrow the forms plugin draws on the right. These sizes leave room for it.
 */
const SELECT_THEME = {
  field: {
    select: {
      sizes: {
        sm: 'py-2 pl-3 pr-9 sm:text-xs',
        md: 'py-2.5 pl-3 pr-10 text-sm',
      },
    },
  },
};

export const EditorSelect = (props) => <Select theme={SELECT_THEME} {...props} />;

// The site's stylesheet lets every input grow to fill a flex row (`input { flex: 1 1 auto }`),
// which stretches a checkbox or radio placed beside its label into a wide bar. These stay their
// own size.
export const EditorCheckbox = ({ className = '', ...props }) => (
  <Checkbox className={`grow-0 shrink-0 ${className}`} {...props} />
);

export const EditorRadio = ({ className = '', ...props }) => (
  <Radio className={`grow-0 shrink-0 ${className}`} {...props} />
);

export const PeriodSelect = ({ days, setDays, id = 'editor-period' }) => {
  const { t } = useTranslation('editor');

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm whitespace-nowrap">
        {t('Period')}
      </label>
      <EditorSelect
        id={id}
        data-cy={id}
        sizing="sm"
        value={days}
        onChange={(e) => setDays(Number(e.target.value))}
      >
        {PERIODS.map((value) => (
          <option key={value} value={value}>
            {t('Last {{days}} days', { days: value })}
          </option>
        ))}
      </EditorSelect>
    </div>
  );
};

export const useFormatDate = () => {
  const { locale } = useLocalization();

  return (value, withTime = true) => {
    if (!value) return '';

    const date = new Date(value);

    if (isNaN(date.getTime())) return String(value);

    return withTime
      ? date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })
      : date.toLocaleDateString(locale, { dateStyle: 'medium' });
  };
};

/**
 * A date with no time of day, as stored (`2024-01-31`). Report dates are saved as midnight UTC,
 * so formatting them in the reader's time zone could show the day before.
 */
export const dateOnly = (value) => {
  if (!value) return '';

  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);

  const date = new Date(value);

  return isNaN(date.getTime()) ? String(value) : date.toISOString().slice(0, 10);
};

export const IncidentLink = ({ id, children }) => (
  <Link to={`/cite/${id}/`} data-cy={`incident-link-${id}`}>
    {children ?? `#${id}`}
  </Link>
);

export const ReportLink = ({ id, children }) => (
  <Link to={`/reports/${id}/`} data-cy={`report-link-${id}`}>
    {children ?? `#${id}`}
  </Link>
);

export const EditIncidentLink = ({ id }) => {
  const { t } = useTranslation('editor');

  return (
    <Link to={`/incidents/edit?incident_id=${id}`} className="text-sm whitespace-nowrap">
      {t('Edit')}
    </Link>
  );
};

export const EditReportLink = ({ id }) => {
  const { t } = useTranslation('editor');

  return (
    <Link to={`/cite/edit?report_number=${id}`} className="text-sm whitespace-nowrap">
      {t('Edit')}
    </Link>
  );
};

export const Loading = () => {
  const { t } = useTranslation('editor');

  return (
    <div className="flex items-center gap-2 my-4" data-cy="editor-loading">
      <Spinner size="sm" />
      {t('Loading...')}
    </div>
  );
};

export const QueryError = ({ error }) => {
  const { t } = useTranslation('editor');

  if (!error) return null;

  return (
    <div className="text-red-700 my-4" data-cy="editor-error">
      {t('Could not load this panel: {{message}}', { message: error.message })}
    </div>
  );
};

export const Empty = ({ children }) => (
  <div className="text-gray-600 my-4" data-cy="editor-empty">
    {children}
  </div>
);

/** A panel's title, description and controls. */
export const PanelHeader = ({ title, description, children }) => (
  <div className="mb-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold m-0">{title}</h2>
      {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
    {description && <p className="text-sm text-gray-600 mt-1 mb-0">{description}</p>}
  </div>
);

const SortIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    className="w-3 h-3 shrink-0"
    aria-hidden="true"
    fill="currentColor"
    viewBox="0 0 320 512"
  >
    <path d="M27.66 224h264.7c24.6 0 36.89-29.78 19.54-47.12l-132.3-136.8c-5.406-5.406-12.47-8.107-19.53-8.107c-7.055 0-14.09 2.701-19.45 8.107L8.119 176.9C-9.229 194.2 3.055 224 27.66 224zM292.3 288H27.66c-24.6 0-36.89 29.77-19.54 47.12l132.5 136.8C145.9 477.3 152.1 480 160 480c7.053 0 14.12-2.703 19.53-8.109l132.3-136.8C329.2 317.8 316.9 288 292.3 288z" />
  </svg>
);

const isBlankValue = (value) =>
  value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);

const comparable = (value) => (Array.isArray(value) ? value[0] : value);

/** Compares two cell values: numbers as numbers, text in natural order, blanks last. */
export const compareCells = (a, b) => {
  if (isBlankValue(a) || isBlankValue(b)) return isBlankValue(a) - isBlankValue(b);

  const x = comparable(a);

  const y = comparable(b);

  if (typeof x === 'number' && typeof y === 'number') return x - y;

  return String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
};

/** The rows in `sort` order; `sort` is `{ key, desc }` or null for the order given. */
export const sortRows = (rows, columns, sort) => {
  if (!sort) return rows;

  const column = columns.find((c) => c.key === sort.key);

  if (!column) return rows;

  const value = column.sortValue || ((row) => row[column.key]);

  return [...rows].sort((x, y) => {
    const a = value(x);

    const b = value(y);

    // Blanks stay last whichever way the column is sorted.
    if (isBlankValue(a) || isBlankValue(b)) return compareCells(a, b);

    return compareCells(a, b) * (sort.desc ? -1 : 1);
  });
};

/**
 * A table whose columns sort when their heading is clicked: ascending, then descending, then
 * back to the order given. A column sorts by `sortValue(row)`, or by `row[key]`; columns without
 * a title, or with `sortable: false`, don't sort. With `sort` and `onSort` the caller sorts (for
 * tables paged by the server); otherwise the rows shown are sorted here.
 */
export const DataTable = ({ columns, rows, rowKey, cy, onRowClick, selectedKey, sort, onSort }) => {
  const { t } = useTranslation('editor');

  const [ownSort, setOwnSort] = useState(null);

  const controlled = typeof onSort === 'function';

  const current = controlled ? sort : ownSort;

  const shown = controlled ? rows : sortRows(rows, columns, ownSort);

  const sortable = (column) => column.sortable ?? Boolean(column.title);

  const next = (column) => {
    if (current?.key !== column.key) return { key: column.key, desc: false };

    return current.desc ? null : { key: column.key, desc: true };
  };

  const change = (column) => (controlled ? onSort(next(column)) : setOwnSort(next(column)));

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm text-left text-gray-700" data-cy={cy}>
        <thead className="text-xs uppercase bg-gray-50 text-gray-700">
          <tr>
            {columns.map((column) => {
              const sorted = current?.key === column.key ? current : null;

              return (
                <th
                  key={column.key}
                  className={`px-3 py-2 ${column.className || ''}`}
                  aria-sort={sorted ? (sorted.desc ? 'descending' : 'ascending') : undefined}
                >
                  {sortable(column) ? (
                    <button
                      type="button"
                      className={`inline-flex items-center gap-1 uppercase font-semibold text-left ${
                        sorted ? 'text-blue-700' : 'hover:text-blue-700'
                      }`}
                      onClick={() => change(column)}
                      title={t('Sort')}
                      data-cy={`sort-${column.key}`}
                    >
                      {column.title}
                      {sorted ? (
                        <span aria-hidden="true">{sorted.desc ? '▼' : '▲'}</span>
                      ) : (
                        <SortIcon />
                      )}
                    </button>
                  ) : (
                    column.title
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => {
            const key = rowKey(row);

            return (
              <tr
                key={key}
                data-cy={`${cy}-row`}
                className={`border-b ${onRowClick ? 'cursor-pointer hover:bg-gray-50' : ''} ${
                  selectedKey === key ? 'bg-blue-50' : ''
                }`}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
              >
                {columns.map((column) => (
                  <td key={column.key} className={`px-3 py-2 align-top ${column.className || ''}`}>
                    {column.render ? column.render(row) : row[column.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

export const Pager = ({ skip, limit, total, setSkip }) => {
  const { t } = useTranslation('editor');

  if (total <= limit) return null;

  return (
    <div className="flex items-center gap-3 mt-3 text-sm">
      <Button
        size="xs"
        color="gray"
        disabled={skip === 0}
        onClick={() => setSkip(Math.max(0, skip - limit))}
      >
        {t('Previous')}
      </Button>
      <span>
        {t('{{first}}–{{last}} of {{total}}', {
          first: skip + 1,
          last: Math.min(skip + limit, total),
          total,
        })}
      </span>
      <Button
        size="xs"
        color="gray"
        disabled={skip + limit >= total}
        onClick={() => setSkip(skip + limit)}
      >
        {t('Next')}
      </Button>
    </div>
  );
};

export const GapBadges = ({ gaps, labels }) => (
  <div className="flex flex-wrap gap-1">
    {gaps.map((gap) => (
      <Badge key={gap} color="info" className="w-fit">
        {labels[gap] || gap}
      </Badge>
    ))}
  </div>
);

/**
 * Runs an editor action, reporting the outcome in a toast. `successMessage` is a string or a
 * function of the result. Returns the result, or null when the action failed.
 */
export const useEditorAction = () => {
  const addToast = useToastContext();

  const { t } = useTranslation('editor');

  const [running, setRunning] = useState(null);

  const run = async (id, action, successMessage) => {
    setRunning(id);

    try {
      const result = await action();

      if (successMessage) {
        addToast({
          message: typeof successMessage === 'function' ? successMessage(result) : successMessage,
          severity: SEVERITY.success,
        });
      }

      return result;
    } catch (error) {
      addToast({
        message: t('That did not work: {{message}}', { message: error.message }),
        severity: SEVERITY.danger,
        error,
      });

      return null;
    } finally {
      setRunning(null);
    }
  };

  return { run, running };
};
