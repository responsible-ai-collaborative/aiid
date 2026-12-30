import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Badge, Button, Textarea } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import { useLocalization } from 'plugins/gatsby-theme-i18n';
import {
  EDITOR_QUEUE_RETRANSLATION,
  EDITOR_TRANSLATION_QUEUE,
  EDITOR_TRANSLATION_STATUS,
} from '../../graphql/editorConsole';
import { USD_PER_MILLION_CHARS } from '../../scripts/translationBudget';
import {
  DataTable,
  EditorCheckbox,
  EditorSelect,
  Empty,
  IncidentLink,
  Loading,
  Pager,
  PanelHeader,
  QueryError,
  ReportLink,
  useEditorAction,
  useFormatDate,
} from './common';

/**
 * Translation status: for each language, the reports and incidents translated, missing a
 * translation, or translated from text that has changed since; what the next translation run
 * would send against its per-run limit; and the last runs, with their failures. Editors can
 * queue records to be translated again. SEE: server/editorConsole/translations.ts
 */

const QUEUE_LIMIT = 25;

const MAX_QUEUE = 500;

/** Record numbers from text such as "12, 15 20-24". Returns null when the text isn't valid. */
export const parseIds = (text) => {
  const ids = [];

  for (const part of text.split(/[\s,]+/).filter(Boolean)) {
    const range = part.match(/^#?(\d+)-#?(\d+)$/);

    if (range) {
      const [from, to] = [Number(range[1]), Number(range[2])];

      if (to < from || to - from >= MAX_QUEUE) return null;

      for (let id = from; id <= to; id++) ids.push(id);
    } else if (/^#?\d+$/.test(part)) {
      ids.push(Number(part.replace('#', '')));
    } else {
      return null;
    }
  }

  return [...new Set(ids)];
};

const useLanguageName = () => {
  const { locale } = useLocalization();

  return useMemo(() => {
    let names = null;

    try {
      names = new Intl.DisplayNames([locale], { type: 'language' });
    } catch {
      names = null;
    }

    return (code) => {
      try {
        return names?.of(code) || code;
      } catch {
        return code;
      }
    };
  }, [locale]);
};

const usd = (chars) => ((chars / 1_000_000) * USD_PER_MILLION_CHARS).toFixed(2);

const Counts = ({ counts }) => {
  const { t } = useTranslation('editor');

  if (!counts) return <span className="text-gray-500">{t('Not translated')}</span>;

  return (
    <div className="flex flex-wrap gap-1">
      <Badge color="success" className="w-fit" title={t('Translated')}>
        {t('{{count}} translated', { count: counts.translated })}
      </Badge>
      <Badge color={counts.missing ? 'warning' : 'gray'} className="w-fit">
        {t('{{count}} missing', { count: counts.missing })}
      </Badge>
      <Badge color={counts.dirty ? 'warning' : 'gray'} className="w-fit">
        {t('{{count}} out of date', { count: counts.dirty })}
      </Badge>
    </div>
  );
};

const Queue = ({ languages }) => {
  const { t } = useTranslation('editor');

  const languageName = useLanguageName();

  const [kind, setKind] = useState('reports');

  const choices = languages.filter((entry) => kind === 'reports' || entry.incidents);

  // Opens on the first language with something waiting
  const firstWaiting = (list, of) =>
    (list.find((entry) => entry[of] && entry[of].missing + entry[of].dirty > 0) || list[0])
      ?.language || '';

  const [language, setLanguage] = useState(() => firstWaiting(choices, kind));

  const [skip, setSkip] = useState(0);

  useEffect(() => {
    setLanguage(firstWaiting(choices, kind));
  }, [kind]);

  useEffect(() => setSkip(0), [kind, language]);

  const { data, loading, error } = useQuery(EDITOR_TRANSLATION_QUEUE, {
    variables: { kind, language, skip, limit: QUEUE_LIMIT },
    skip: !language,
    fetchPolicy: 'network-only',
  });

  const queue = data?.editorTranslationQueue;

  return (
    <section className="mb-8" data-cy="translation-queue">
      <h3 className="text-lg font-semibold">{t('Waiting for the next run')}</h3>
      <div className="flex flex-wrap gap-3 my-2">
        <EditorSelect
          sizing="sm"
          aria-label={t('Records')}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          data-cy="translation-queue-kind"
        >
          <option value="reports">{t('Reports')}</option>
          <option value="incidents">{t('Incidents')}</option>
        </EditorSelect>
        <EditorSelect
          sizing="sm"
          aria-label={t('Language')}
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          data-cy="translation-queue-language"
        >
          {choices.map((entry) => (
            <option key={entry.language} value={entry.language}>
              {languageName(entry.language)}
            </option>
          ))}
        </EditorSelect>
      </div>
      <QueryError error={error} />
      {loading && !queue && <Loading />}
      {queue && queue.total === 0 && <Empty>{t('Nothing is waiting in this language.')}</Empty>}
      {queue && queue.total > 0 && (
        <>
          <DataTable
            cy="translation-queue-table"
            rowKey={(row) => row.id}
            rows={queue.items}
            columns={[
              {
                key: 'id',
                title: kind === 'reports' ? t('Report') : t('Incident'),
                render: (row) =>
                  kind === 'reports' ? <ReportLink id={row.id} /> : <IncidentLink id={row.id} />,
              },
              { key: 'title', title: t('Title') },
              {
                key: 'state',
                title: t('Translation'),
                render: (row) => (row.state === 'dirty' ? t('Out of date') : t('Missing')),
              },
              {
                key: 'chars',
                title: t('Characters'),
                render: (row) => row.chars.toLocaleString(),
              },
            ]}
          />
          <Pager skip={skip} limit={QUEUE_LIMIT} total={queue.total} setSkip={setSkip} />
        </>
      )}
    </section>
  );
};

const Retranslate = ({ languages, onDone }) => {
  const { t } = useTranslation('editor');

  const languageName = useLanguageName();

  const [kind, setKind] = useState('reports');

  const [text, setText] = useState('');

  const [chosen, setChosen] = useState([]);

  const [queueRetranslation] = useMutation(EDITOR_QUEUE_RETRANSLATION);

  const { run, running } = useEditorAction();

  const choices = languages.filter((entry) => kind === 'reports' || entry.incidents);

  const ids = parseIds(text);

  const valid = ids && ids.length > 0 && ids.length <= MAX_QUEUE;

  const selected = chosen.filter((code) => choices.some((entry) => entry.language === code));

  const submit = async () => {
    if (
      !confirm(
        t(
          'Mark the translations of {{count}} records in {{languages}} to be translated again? The next production run will send their text to Google Translate.',
          { count: ids.length, languages: selected.map(languageName).join(', ') }
        )
      )
    ) {
      return;
    }

    const result = await run(
      'retranslate',
      () => queueRetranslation({ variables: { kind, ids, languages: selected } }),
      (response) => {
        const { marked, untranslated } = response.data.editorQueueRetranslation;

        return untranslated.length
          ? t(
              'Marked {{marked}} translations. {{count}} records had no translation yet; the next run translates them anyway.',
              { marked, count: untranslated.length }
            )
          : t('Marked {{marked}} translations to be translated again.', { marked });
      }
    );

    if (result) {
      setText('');
      onDone();
    }
  };

  return (
    <section className="mb-8" data-cy="translation-retranslate">
      <h3 className="text-lg font-semibold">{t('Translate again')}</h3>
      <p className="text-sm text-gray-600">
        {t(
          'Marks stored translations as out of date, so the next run replaces them, for example after a bad machine translation. Nothing is sent now, and runs outside production never send anything.'
        )}
      </p>
      <div className="flex flex-wrap items-start gap-4">
        <EditorSelect
          sizing="sm"
          aria-label={t('Records')}
          value={kind}
          onChange={(e) => setKind(e.target.value)}
          data-cy="retranslate-kind"
        >
          <option value="reports">{t('Reports')}</option>
          <option value="incidents">{t('Incidents')}</option>
        </EditorSelect>
        <div className="flex-1 min-w-[16rem]">
          <Textarea
            rows={2}
            aria-label={t('Record numbers')}
            placeholder={t('Numbers, such as 12, 15 20-24')}
            value={text}
            onChange={(e) => setText(e.target.value)}
            data-cy="retranslate-ids"
          />
          {text && !valid && (
            <div className="text-sm text-red-700">
              {t('Enter up to {{max}} numbers or ranges.', { max: MAX_QUEUE })}
            </div>
          )}
        </div>
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">{t('Languages')}</legend>
          {choices.map((entry) => (
            <label key={entry.language} className="flex items-center gap-1 text-sm">
              <EditorCheckbox
                checked={chosen.includes(entry.language)}
                onChange={(e) =>
                  setChosen((current) =>
                    e.target.checked
                      ? [...current, entry.language]
                      : current.filter((code) => code !== entry.language)
                  )
                }
                data-cy={`retranslate-language-${entry.language}`}
              />
              {languageName(entry.language)}
            </label>
          ))}
        </fieldset>
        <Button
          size="sm"
          disabled={!valid || selected.length === 0 || !!running}
          onClick={submit}
          data-cy="retranslate-submit"
        >
          {t('Translate again')}
        </Button>
      </div>
    </section>
  );
};

const TranslationStatus = () => {
  const { t } = useTranslation('editor');

  const formatDate = useFormatDate();

  const languageName = useLanguageName();

  const { data, loading, error, refetch } = useQuery(EDITOR_TRANSLATION_STATUS, {
    fetchPolicy: 'network-only',
  });

  const status = data?.editorTranslationStatus;

  const pending = status ? status.pending_chars.reports + status.pending_chars.incidents : 0;

  const limit = status?.max_chars_per_run;

  return (
    <div data-cy="panel-translations">
      <PanelHeader
        title={t('Translation status')}
        description={t(
          'Reports and incidents are translated by a scheduled run, which only sends text to Google Translate on production. A translation is out of date when its source text changed after it was made.'
        )}
      >
        <Button size="sm" color="gray" onClick={() => refetch()} disabled={loading}>
          {t('Check again')}
        </Button>
      </PanelHeader>
      <QueryError error={error} />
      {loading && !status && <Loading />}
      {status && (
        <>
          <section className="mb-8" data-cy="translation-languages">
            {status.languages.length === 0 ? (
              <Empty>{t('No languages are configured besides English.')}</Empty>
            ) : (
              <DataTable
                cy="translation-languages-table"
                rowKey={(row) => row.language}
                rows={status.languages}
                columns={[
                  {
                    key: 'language',
                    title: t('Language'),
                    render: (row) => languageName(row.language),
                  },
                  {
                    key: 'reports',
                    title: t('Reports'),
                    sortable: false,
                    render: (row) => <Counts counts={row.reports} />,
                  },
                  {
                    key: 'incidents',
                    title: t('Incidents'),
                    sortable: false,
                    render: (row) => <Counts counts={row.incidents} />,
                  },
                  {
                    key: 'chars',
                    title: t('Characters to send'),
                    sortValue: (row) => row.reports.chars + (row.incidents?.chars || 0),
                    render: (row) =>
                      (row.reports.chars + (row.incidents?.chars || 0)).toLocaleString(),
                  },
                ]}
              />
            )}
            <p className="text-sm mt-3" data-cy="translation-next-run">
              {t('The next run would send {{chars}} characters (about USD {{usd}}).', {
                chars: pending.toLocaleString(),
                usd: usd(pending),
              })}{' '}
              {limit != null &&
                t('Its per-run limit is {{limit}} characters.', { limit: limit.toLocaleString() })}
            </p>
            {limit != null && pending > limit && (
              <p className="text-sm text-red-700" data-cy="translation-over-limit">
                {t(
                  'That is over the limit, so the next run will stop before translating anything. Find out why so much is waiting, or raise TRANSLATE_MAX_CHARS_PER_RUN for one run.'
                )}
              </p>
            )}
          </section>
          <Queue languages={status.languages} />
          <Retranslate languages={status.languages} onDone={refetch} />
          <section data-cy="translation-runs">
            <h3 className="text-lg font-semibold">{t('Recent runs')}</h3>
            {status.runs.length === 0 ? (
              <Empty>{t('No runs recorded yet.')}</Empty>
            ) : (
              <DataTable
                cy="translation-runs-table"
                rowKey={(row) => `${row.kind}-${row.started_at}`}
                rows={status.runs}
                columns={[
                  {
                    key: 'started_at',
                    title: t('Started'),
                    className: 'whitespace-nowrap',
                    render: (row) => formatDate(row.started_at),
                  },
                  {
                    key: 'kind',
                    title: t('Records'),
                    render: (row) => (row.kind === 'reports' ? t('Reports') : t('Incidents')),
                  },
                  {
                    key: 'dry_run',
                    title: t('Mode'),
                    render: (row) =>
                      row.dry_run ? (
                        <Badge color="gray" className="w-fit">
                          {t('Dry run')}
                        </Badge>
                      ) : (
                        <Badge color="info" className="w-fit">
                          {t('Live')}
                        </Badge>
                      ),
                  },
                  {
                    key: 'planned_chars',
                    title: t('Planned'),
                    render: (row) => row.planned_chars.toLocaleString(),
                  },
                  {
                    key: 'chars_sent',
                    title: t('Sent'),
                    render: (row) => row.chars_sent.toLocaleString(),
                  },
                  {
                    key: 'failures',
                    title: t('Result'),
                    sortValue: (row) => row.failures.length,
                    render: (row) => (
                      <>
                        {row.error && <div className="text-red-700 text-xs">{row.error}</div>}
                        {row.failures.length > 0 ? (
                          <details>
                            <summary className="cursor-pointer text-sm text-red-700">
                              {t('{{count}} failed', { count: row.failures.length })}
                            </summary>
                            <ul className="text-xs list-disc pl-4">
                              {row.failures.map((failure) => (
                                <li key={`${failure.id}-${failure.language}`}>
                                  {failure.id} [{failure.language}] {failure.message}
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          !row.error && <span className="text-sm">{t('OK')}</span>
                        )}
                      </>
                    ),
                  },
                ]}
              />
            )}
          </section>
        </>
      )}
    </div>
  );
};

export default TranslationStatus;
