/**
 * The review queue's filters (/apps/submitted/) as a query string, so a filtered queue can be
 * linked to (the editor console's submitter panel does) and survives a reload.
 *
 *   title=…           title contains
 *   submitter=…       a submitter's name
 *   account=…         submitted while logged in to this account (a user id)
 *   editor=…          an editor's full name, or "unassigned"
 *   status=…          pendingReview, inReview or rejected
 *   rejected=1        show rejected submissions
 *   date_field=…      the date the Dates column filters and sorts by
 *   from=…&to=…       dates (YYYY-MM-DD) the date field falls between
 *   sort=…            title, date or status; a leading "-" sorts descending
 *
 * SEE: src/components/submissions/SubmissionList.js
 */

/** Query parameter ↔ the table's filter column. */
const FILTER_PARAMS = {
  title: 'title',
  submitter: 'submitters',
  editor: 'incident_editors',
  status: 'status',
};

/** Query sort name ↔ the table's sort column. */
const SORT_PARAMS = {
  title: 'title',
  date: 'incident_date',
  status: 'status',
};

export const DATE_FIELDS = ['incident_date', 'date_published', 'date_submitted'];

/** The parameters that filter the queue; "Clear filters" removes them. */
export const FILTER_KEYS = [...Object.keys(FILTER_PARAMS), 'account', 'rejected', 'from', 'to'];

const ALL_KEYS = [...FILTER_KEYS, 'date_field', 'sort'];

const pad = (number) => String(number).padStart(2, '0');

/** A time as the reader's local date, YYYY-MM-DD. */
export const localDate = (time) => {
  const date = new Date(time);

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** The start of a local date, or its last millisecond with `end`; null if it isn't a date. */
export const localTime = (value, end = false) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');

  if (!match) return null;

  const [, year, month, day] = match.map(Number);

  const date = end
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);

  return isNaN(date.getTime()) ? null : date.getTime();
};

/**
 * Reads the queue's state from a query string. Each value is null when its parameter is absent,
 * so the caller can fall back to what it remembers.
 */
export const parseQueueQuery = (search) => {
  const params = new URLSearchParams(search || '');

  const filters = Object.entries(FILTER_PARAMS)
    .filter(([param]) => params.get(param))
    .map(([param, id]) => ({ id, value: params.get(param) }));

  const sort = params.get('sort');

  const sortName = sort?.replace(/^-/, '');

  const from = localTime(params.get('from'));

  const to = localTime(params.get('to'), true);

  const dateField = params.get('date_field');

  return {
    filters,
    sortBy:
      sortName && SORT_PARAMS[sortName]
        ? [{ id: SORT_PARAMS[sortName], desc: sort.startsWith('-') }]
        : null,
    showRejected: params.has('rejected') ? params.get('rejected') === '1' : null,
    account: params.get('account') || null,
    dateField: DATE_FIELDS.includes(dateField) ? dateField : null,
    dateRange: from !== null && to !== null && from <= to ? [from, to] : null,
  };
};

/**
 * Writes the queue's state into a query string, keeping any other parameters of `search`.
 * The date field is written only when the dates filter or the sort by date uses it.
 */
export const queueQueryString = (state, search = '') => {
  const params = new URLSearchParams(search || '');

  for (const key of ALL_KEYS) params.delete(key);

  for (const [param, id] of Object.entries(FILTER_PARAMS)) {
    const filter = (state.filters || []).find((f) => f.id === id);

    if (filter && typeof filter.value === 'string' && filter.value !== '') {
      params.set(param, filter.value);
    }
  }

  if (state.account) params.set('account', state.account);

  if (state.showRejected) params.set('rejected', '1');

  const sort = (state.sortBy || [])[0];

  const sortName = sort && Object.keys(SORT_PARAMS).find((name) => SORT_PARAMS[name] === sort.id);

  if (sortName) params.set('sort', `${sort.desc ? '-' : ''}${sortName}`);

  const range = state.dateRange;

  if (range && range.length === 2) {
    params.set('from', localDate(range[0]));
    params.set('to', localDate(range[1]));
  }

  if (
    state.dateField &&
    state.dateField !== DATE_FIELDS[0] &&
    (params.has('from') || sortName === 'date')
  ) {
    params.set('date_field', state.dateField);
  }

  const query = params.toString();

  return query ? `?${query}` : '';
};

/** Whether a query string filters the queue. */
export const hasQueueFilters = (search) => {
  const params = new URLSearchParams(search || '');

  return FILTER_KEYS.some((key) => params.has(key));
};

/** The queue filtered to one submitter, rejected submissions shown, pending review first. */
export const submitterQueueUrl = ({ account, name }) => {
  const params = new URLSearchParams();

  if (account) params.set('account', account);
  else if (name) params.set('submitter', name);

  params.set('rejected', '1');
  params.set('sort', 'status');

  return `/apps/submitted/?${params.toString()}`;
};
