import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button, Label, TextInput } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import {
  EDITOR_GENERATIVE_COVERS,
  EDITOR_REMOVE_GENERATIVE_COVER,
  EDITOR_USE_GENERATIVE_COVER,
} from '../../graphql/editorConsole';
import {
  DataTable,
  EditorSelect,
  Empty,
  IncidentLink,
  Loading,
  PanelHeader,
  QueryError,
  useEditorAction,
  useFormatDate,
} from './common';

/**
 * Generative covers: images generated for incidents that have none, from the generative covers
 * gallery. Using a cover makes it the incident's image. SEE: server/editorConsole/generativeCovers.ts
 */

const GALLERY_URL = 'https://responsible-ai-collaborative.github.io/generative-covers/';

/** A Cloudinary delivery address with a transformation, for thumbnails and previews. */
export const transformed = (url, transformation) =>
  url.includes('/image/upload/')
    ? url.replace('/image/upload/', `/image/upload/${transformation}/`)
    : url;

const THUMBNAIL = 'c_fill,w_240,h_160,f_auto,q_auto';

const LARGE = 'c_limit,w_1200,f_auto,q_auto';

const STATUS_COLORS = {
  needs_image: 'warning',
  report_image: 'info',
  has_image: 'success',
  cover_in_use: 'success',
  missing_incident: 'gray',
};

const useStatusLabels = () => {
  const { t } = useTranslation('editor');

  return {
    needs_image: t('Needs an image'),
    report_image: t('A report has an image'),
    has_image: t('Has an image'),
    cover_in_use: t('Cover in use'),
    missing_incident: t('Incident not found'),
  };
};

/** The covers shown for a status filter. */
const FILTERS = {
  needs_image: (cover) => cover.status === 'needs_image',
  cover_in_use: (cover) => cover.status === 'cover_in_use',
  has_image: (cover) => cover.status === 'has_image' || cover.status === 'report_image',
  all: () => true,
};

export const matchesSearch = (cover, search) => {
  const query = search.trim().toLowerCase().replace(/^#/, '');

  if (!query) return true;

  return (
    String(cover.incident_id) === query ||
    String(cover.incident_id).includes(query) ||
    (cover.title || '').toLowerCase().includes(query)
  );
};

const StatusBadge = ({ status }) => {
  const labels = useStatusLabels();

  return (
    <Badge color={STATUS_COLORS[status] || 'gray'} className="w-fit" data-cy="cover-status">
      {labels[status] || status}
    </Badge>
  );
};

const CoverActions = ({ cover, running, onUse, onRemove, size = 'xs' }) => {
  const { t } = useTranslation('editor');

  if (cover.status === 'needs_image') {
    return (
      <Button size={size} disabled={!!running} onClick={() => onUse(cover)} data-cy="use-cover">
        {t('Use this cover')}
      </Button>
    );
  }

  if (cover.status === 'cover_in_use') {
    return (
      <Button
        size={size}
        color="gray"
        disabled={!!running}
        onClick={() => onRemove(cover)}
        data-cy="remove-cover"
      >
        {t('Remove cover')}
      </Button>
    );
  }

  return null;
};

/** One cover at a time, large, to decide quickly. */
const Review = ({ covers, index, setIndex, running, onUse, onRemove, onClose }) => {
  const { t } = useTranslation('editor');

  const cover = covers[index];

  const next = useCallback(() => setIndex((i) => Math.min(i + 1, covers.length)), [covers.length]);

  const previous = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);

  const use = useCallback(async () => {
    if (cover && cover.status === 'needs_image' && !running) {
      if (await onUse(cover)) next();
    }
  }, [cover, running, onUse, next]);

  useEffect(() => {
    const onKey = (event) => {
      if (
        event.target instanceof HTMLElement &&
        /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)
      ) {
        return;
      }

      if (event.key === 'ArrowRight' || event.key === 's') next();
      else if (event.key === 'ArrowLeft') previous();
      else if (event.key === 'u' || event.key === 'Enter') use();
      else if (event.key === 'Escape') onClose();
      else return;

      event.preventDefault();
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [next, previous, use, onClose]);

  if (!cover) {
    return (
      <div className="border rounded-lg p-6 text-center" data-cy="cover-review">
        <p className="mt-0">{t('You have seen every cover in this list.')}</p>
        <div className="flex justify-center gap-2">
          <Button size="sm" color="gray" onClick={() => setIndex(0)}>
            {t('Start again')}
          </Button>
          <Button size="sm" onClick={onClose}>
            {t('Back to the table')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="border rounded-lg p-4" data-cy="cover-review">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <span className="text-sm text-gray-600" data-cy="cover-review-position">
          {t('{{position}} of {{count}}', { position: index + 1, count: covers.length })}
        </span>
        <span className="text-xs text-gray-500">
          {t('Keys: U or Enter uses the cover, → or S skips, ← goes back, Esc closes.')}
        </span>
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <a href={cover.cover_url} target="_blank" rel="noreferrer">
          <img
            src={transformed(cover.cover_url, LARGE)}
            alt={t('Generated cover for incident {{id}}', { id: cover.incident_id })}
            className="w-full h-auto rounded border bg-gray-50"
            data-cy="cover-review-image"
          />
        </a>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold mt-0">
            <IncidentLink id={cover.incident_id} /> {cover.title || t('Untitled')}
          </h3>
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600 mb-2">
            {cover.date && <span>{cover.date}</span>}
            <span>{t('{{count}} reports', { count: cover.report_count })}</span>
            <StatusBadge status={cover.status} />
          </div>
          {cover.description && (
            <p className="text-sm max-h-60 overflow-y-auto">{cover.description}</p>
          )}
          {cover.model && (
            <p className="text-xs text-gray-500">
              {t('Made with {{model}}', { model: cover.model })}
            </p>
          )}
          <div className="flex flex-wrap gap-2 mt-4">
            <CoverActions
              cover={cover}
              running={running}
              onUse={use}
              onRemove={onRemove}
              size="sm"
            />
            <Button size="sm" color="gray" onClick={next} data-cy="skip-cover">
              {t('Skip')}
            </Button>
            <Button size="sm" color="gray" onClick={previous} disabled={index === 0}>
              {t('Previous')}
            </Button>
            <Button size="sm" color="gray" onClick={onClose}>
              {t('Back to the table')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

const GenerativeCovers = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const [filter, setFilter] = useState('needs_image');

  const [search, setSearch] = useState('');

  // Reviewing: the covers listed when the review started, so a used cover stays in place.
  const [review, setReview] = useState(null);

  const [index, setIndex] = useState(0);

  const { data, loading, error, refetch } = useQuery(EDITOR_GENERATIVE_COVERS, {
    variables: { fresh: false },
    fetchPolicy: 'network-only',
    notifyOnNetworkStatusChange: true,
  });

  const [applyCover] = useMutation(EDITOR_USE_GENERATIVE_COVER);

  const [removeCover] = useMutation(EDITOR_REMOVE_GENERATIVE_COVER);

  const { run, running } = useEditorAction();

  const result = data?.editorGenerativeCovers;

  const covers = useMemo(
    () => (result?.covers || []).filter(FILTERS[filter]).filter((c) => matchesSearch(c, search)),
    [result, filter, search]
  );

  const counts = useMemo(() => {
    const all = result?.covers || [];

    return Object.fromEntries(
      Object.entries(FILTERS).map(([key, test]) => [key, all.filter(test).length])
    );
  }, [result]);

  // The review list follows the latest statuses without reordering.
  const reviewing = useMemo(() => {
    if (!review) return null;

    const byId = new Map((result?.covers || []).map((cover) => [cover.incident_id, cover]));

    return review.map((id) => byId.get(id)).filter(Boolean);
  }, [review, result]);

  const messages = {
    has_image: t('That incident has an image now, from one of its reports.'),
    already_in_use: t('That cover is already the incident’s image.'),
    not_in_use: t('That cover is not the incident’s image.'),
  };

  const doUse = async (cover) => {
    const response = await run(
      `use-${cover.incident_id}`,
      () => applyCover({ variables: { incident_id: cover.incident_id } }),
      (response) =>
        messages[response?.data?.editorUseGenerativeCover?.message] ||
        t('Incident {{id}} now uses its generative cover.', { id: cover.incident_id })
    );

    if (response) await refetch({ fresh: false });

    return !!response;
  };

  const doRemove = async (cover) => {
    const response = await run(
      `remove-${cover.incident_id}`,
      () => removeCover({ variables: { incident_id: cover.incident_id } }),
      (response) =>
        messages[response?.data?.editorRemoveGenerativeCover?.message] ||
        t('Removed the generative cover from incident {{id}}.', { id: cover.incident_id })
    );

    if (response) await refetch({ fresh: false });

    return !!response;
  };

  const startReview = () => {
    setReview(covers.map((cover) => cover.incident_id));
    setIndex(0);
  };

  return (
    <div data-cy="panel-generative-covers">
      <PanelHeader
        title={t('Generative Covers')}
        description={t(
          'Covers generated for incidents whose reports have no image. Using a cover makes it the incident’s image, shown on the site after the next build.'
        )}
      >
        <a href={GALLERY_URL} target="_blank" rel="noreferrer" className="text-sm">
          {t('Open the gallery')}
        </a>
        <Button
          size="sm"
          color="gray"
          onClick={() => refetch({ fresh: true })}
          disabled={loading}
          data-cy="covers-refresh"
        >
          {t('Check again')}
        </Button>
      </PanelHeader>
      <QueryError error={error} />
      {loading && !result && <Loading />}
      {result && (
        <>
          <p className="text-sm text-gray-600" data-cy="covers-generated">
            {result.generated_at
              ? t('The gallery was last updated {{when}}.', {
                  when: formatDate(result.generated_at),
                })
              : t('The gallery does not say when it was updated.')}
          </p>
          {result.error && (
            <p className="text-sm text-red-700">
              {t('The gallery reports a problem: {{error}}', { error: result.error })}
            </p>
          )}
          {reviewing ? (
            <Review
              covers={reviewing}
              index={index}
              setIndex={setIndex}
              running={running}
              onUse={doUse}
              onRemove={doRemove}
              onClose={() => setReview(null)}
            />
          ) : (
            <>
              <div className="flex flex-wrap items-end gap-3 mb-4">
                <div>
                  <Label htmlFor="covers-filter" className="block mb-1 text-sm">
                    {t('Show')}
                  </Label>
                  <EditorSelect
                    id="covers-filter"
                    sizing="sm"
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    data-cy="covers-filter"
                  >
                    <option value="needs_image">
                      {t('Incidents without an image ({{count}})', { count: counts.needs_image })}
                    </option>
                    <option value="cover_in_use">
                      {t('Covers in use ({{count}})', { count: counts.cover_in_use })}
                    </option>
                    <option value="has_image">
                      {t('Incidents with another image ({{count}})', { count: counts.has_image })}
                    </option>
                    <option value="all">
                      {t('All covers ({{count}})', { count: counts.all })}
                    </option>
                  </EditorSelect>
                </div>
                <div>
                  <Label htmlFor="covers-search" className="block mb-1 text-sm">
                    {t('Incident number or title')}
                  </Label>
                  <TextInput
                    id="covers-search"
                    sizing="sm"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    data-cy="covers-search"
                  />
                </div>
                <Button
                  size="sm"
                  onClick={startReview}
                  disabled={covers.length === 0}
                  data-cy="covers-review"
                >
                  {t('Review one by one ({{count}})', { count: covers.length })}
                </Button>
              </div>
              {covers.length === 0 ? (
                <Empty>{t('No covers match.')}</Empty>
              ) : (
                <DataTable
                  cy="covers-table"
                  rowKey={(cover) => cover.incident_id}
                  rows={covers}
                  columns={[
                    {
                      key: 'cover',
                      title: t('Cover'),
                      sortable: false,
                      render: (cover) => (
                        <button
                          type="button"
                          className="block"
                          title={t('Review from this cover')}
                          onClick={() => {
                            setReview(covers.map((c) => c.incident_id));
                            setIndex(covers.indexOf(cover));
                          }}
                        >
                          <img
                            src={transformed(cover.cover_url, THUMBNAIL)}
                            alt={t('Generated cover for incident {{id}}', {
                              id: cover.incident_id,
                            })}
                            loading="lazy"
                            width={120}
                            height={80}
                            className="w-[120px] h-[80px] object-cover rounded border bg-gray-50"
                          />
                        </button>
                      ),
                    },
                    {
                      key: 'incident_id',
                      title: t('Incident'),
                      render: (cover) => (
                        <>
                          <IncidentLink id={cover.incident_id} /> {cover.title}
                        </>
                      ),
                    },
                    { key: 'date', title: t('Date'), className: 'whitespace-nowrap' },
                    { key: 'report_count', title: t('Reports') },
                    {
                      key: 'status',
                      title: t('Status'),
                      render: (cover) => <StatusBadge status={cover.status} />,
                    },
                    {
                      key: 'actions',
                      title: '',
                      render: (cover) => (
                        <CoverActions
                          cover={cover}
                          running={running}
                          onUse={doUse}
                          onRemove={doRemove}
                        />
                      ),
                    },
                  ]}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};

export default GenerativeCovers;
