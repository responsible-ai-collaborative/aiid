import React, { useMemo, useState } from 'react';
import { Badge, Button, Select, Spinner } from 'flowbite-react';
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

export const PeriodSelect = ({ days, setDays, id = 'editor-period' }) => {
  const { t } = useTranslation('editor');

  return (
    <div className="flex items-center gap-2">
      <label htmlFor={id} className="text-sm whitespace-nowrap">
        {t('Period')}
      </label>
      <Select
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
      </Select>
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

export const DataTable = ({ columns, rows, rowKey, cy, onRowClick, selectedKey }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm text-left text-gray-700" data-cy={cy}>
      <thead className="text-xs uppercase bg-gray-50 text-gray-600">
        <tr>
          {columns.map((column) => (
            <th key={column.key} className={`px-3 py-2 ${column.className || ''}`}>
              {column.title}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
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

export const Pager = ({ skip, limit, total, setSkip }) => {
  const { t } = useTranslation('editor');

  if (total <= limit) return null;

  return (
    <div className="flex items-center gap-3 mt-3 text-sm">
      <Button
        size="xs"
        color="light"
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
        color="light"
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
      <Badge key={gap} color="warning" className="w-fit">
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
