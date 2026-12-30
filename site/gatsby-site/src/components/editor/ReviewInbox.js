import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@apollo/client';
import { Badge, Button } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import Link from 'components/ui/Link';
import { EDITOR_REVIEW_INBOX } from '../../graphql/editorConsole';
import { Empty, Loading, PanelHeader, QueryError, useFormatDate } from './common';

/**
 * Everything waiting for an editor, oldest first: pending submissions, flagged reports and
 * similar incidents, unreviewed variants, news digest matches and unpublished classifications.
 * Move through the queue with the arrow keys (or j and k) and press Enter to open the selected
 * item, in a new tab so the queue stays open. SEE: server/editorConsole/reviewInbox.ts
 */

export const INBOX_KINDS = [
  'submission',
  'flagged_report',
  'similarity_flag',
  'variant',
  'news_article',
  'classification',
];

const DAY = 24 * 60 * 60 * 1000;

const useWaited = () => {
  const { t } = useTranslation('editor');

  return (since, now = Date.now()) => {
    if (!since) return '';

    const days = Math.floor((now - new Date(since).getTime()) / DAY);

    if (days < 1) return t('Today');

    return days === 1 ? t('1 day') : t('{{days}} days', { days });
  };
};

const ReviewInbox = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const waited = useWaited();

  const { data, loading, error, refetch } = useQuery(EDITOR_REVIEW_INBOX, {
    fetchPolicy: 'network-only',
  });

  const [kind, setKind] = useState('all');

  const [selected, setSelected] = useState(0);

  const listRef = useRef(null);

  const openRef = useRef(null);

  const labels = {
    submission: t('Submission'),
    flagged_report: t('Flagged report'),
    similarity_flag: t('“Not similar” flag'),
    variant: t('Variant'),
    news_article: t('News digest article'),
    classification: t('Unpublished classification'),
  };

  const inbox = data?.editorReviewInbox;

  const counts = useMemo(
    () => Object.fromEntries((inbox?.counts || []).map((count) => [count.kind, count.count])),
    [inbox]
  );

  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);

  const items = useMemo(
    () => (inbox?.items || []).filter((item) => kind === 'all' || item.kind === kind),
    [inbox, kind]
  );

  useEffect(() => setSelected(0), [kind]);

  const current = items[Math.min(selected, items.length - 1)];

  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [selected, kind]);

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'j') {
      event.preventDefault();
      setSelected((index) => Math.min(index + 1, items.length - 1));
    } else if (event.key === 'ArrowUp' || event.key === 'k') {
      event.preventDefault();
      setSelected((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && current) {
      event.preventDefault();
      openRef.current?.querySelector('a')?.click();
    }
  };

  const shown = (key) => (inbox?.items || []).filter((item) => item.kind === key).length;

  return (
    <div data-cy="panel-inbox">
      <PanelHeader
        title={t('Review inbox')}
        description={t(
          'Everything waiting for an editor, oldest first. Move through the queue with the arrow keys or j and k, and press Enter to open an item in a new tab.'
        )}
      >
        <Button size="sm" color="gray" onClick={() => refetch()} disabled={loading}>
          {t('Check again')}
        </Button>
      </PanelHeader>
      <QueryError error={error} />
      {loading && !inbox && <Loading />}
      {inbox && (
        <>
          <div className="flex flex-wrap gap-2 mb-4" role="group" aria-label={t('Kinds')}>
            {['all', ...INBOX_KINDS].map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setKind(key)}
                aria-pressed={kind === key}
                data-cy={`inbox-kind-${key}`}
                className={`px-3 py-1 rounded-full text-sm border ${
                  kind === key
                    ? 'bg-blue-700 border-blue-700 text-white'
                    : 'bg-white border-gray-300 text-gray-900 hover:bg-gray-100'
                }`}
              >
                {key === 'all' ? t('All') : labels[key]} ({key === 'all' ? total : counts[key] ?? 0}
                )
              </button>
            ))}
          </div>
          {kind !== 'all' && (counts[kind] ?? 0) > shown(kind) && (
            <p className="text-sm text-gray-600">
              {t('Showing the oldest {{shown}} of {{count}}.', {
                shown: shown(kind),
                count: counts[kind],
              })}
            </p>
          )}
          {items.length === 0 ? (
            <Empty>{t('Nothing is waiting for an editor.')}</Empty>
          ) : (
            <div className="grid gap-4 md:grid-cols-5">
              <ul
                ref={listRef}
                role="listbox"
                tabIndex={0}
                aria-label={t('Review inbox')}
                aria-activedescendant={
                  current ? `inbox-item-${current.kind}-${current.id}` : undefined
                }
                onKeyDown={onKeyDown}
                data-cy="inbox-list"
                className="md:col-span-2 max-h-[70vh] overflow-y-auto border rounded-lg divide-y focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                {items.map((item, index) => (
                  <li
                    key={`${item.kind}-${item.id}`}
                    id={`inbox-item-${item.kind}-${item.id}`}
                    role="option"
                    aria-selected={current === item}
                    data-cy="inbox-item"
                    // Selecting on mouse down leaves focus on the list, so the keys work after a click
                    onMouseDown={() => setSelected(index)}
                    className={`px-3 py-2 cursor-pointer ${
                      current === item ? 'bg-blue-50' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge color="gray" className="w-fit">
                        {labels[item.kind]}
                      </Badge>
                      <span className="text-xs text-gray-600 whitespace-nowrap">
                        {waited(item.since)}
                      </span>
                    </div>
                    <div className="text-sm mt-1 line-clamp-2">{item.title || item.id}</div>
                  </li>
                ))}
              </ul>
              {current && (
                <section
                  className="md:col-span-3 border rounded-lg p-4 self-start"
                  data-cy="inbox-detail"
                  aria-live="polite"
                >
                  <Badge color="info" className="w-fit mb-2">
                    {labels[current.kind]}
                  </Badge>
                  <h3 className="text-lg font-semibold break-words">
                    {current.title || current.id}
                  </h3>
                  <dl className="text-sm grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 my-3">
                    {current.detail && (
                      <>
                        <dt className="text-gray-600">{t('Details')}</dt>
                        <dd className="break-all">{current.detail}</dd>
                      </>
                    )}
                    <dt className="text-gray-600">{t('Waiting since')}</dt>
                    <dd>
                      {formatDate(current.since)} ({waited(current.since)})
                    </dd>
                    <dt className="text-gray-600">{t('ID')}</dt>
                    <dd className="break-all">{current.id}</dd>
                  </dl>
                  <span ref={openRef}>
                    <Link
                      to={current.link}
                      target="_blank"
                      rel="noreferrer"
                      data-cy="inbox-open"
                      className="inline-block px-3 py-1.5 rounded-lg text-sm font-medium bg-blue-700 text-white hover:bg-blue-800 hover:text-white"
                    >
                      {t('Open')}
                    </Link>
                  </span>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ReviewInbox;
