import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@apollo/client';
import { Button, Label, Modal } from 'flowbite-react';
import { useTranslation } from 'react-i18next';
import { EDITOR_MERGE_REPORTS, EDITOR_REPORT_MERGE_PREVIEW } from '../../graphql/editorConsole';
import {
  EditorRadio,
  IncidentLink,
  Loading,
  QueryError,
  ReportLink,
  useEditorAction,
} from './common';

/**
 * Compares two possible duplicate reports field by field and merges them: the editor picks each
 * field's value and which report number is kept; the other report is deleted and the kept one
 * takes its place in every incident. SEE: server/editorConsole/reportMerge.ts
 */

const useFieldLabels = () => {
  const { t } = useTranslation('editor');

  return {
    title: t('Title'),
    url: t('Address'),
    authors: t('Authors'),
    submitters: t('Submitters'),
    date_published: t('Publication date'),
    date_submitted: t('Submission date'),
    date_downloaded: t('Download date'),
    language: t('Language'),
    description: t('Description'),
    text: t('Text'),
    image_url: t('Image'),
    tags: t('Tags'),
    is_incident_report: t('Report type'),
    inputs_outputs: t('Inputs and outputs'),
    editor_notes: t('Editor notes'),
  };
};

const useProblemLabels = () => {
  const { t } = useTranslation('editor');

  return {
    same_report: t('The two reports are the same'),
    report_missing: t('One of the reports no longer exists'),
    classification_conflict: t(
      'Both reports are classified in the same taxonomy; combine those classifications by hand first'
    ),
  };
};

/** The report with the longer text is kept unless the editor chooses otherwise. */
export const defaultWinner = (a, b) => (b.text_length > a.text_length ? 'b' : 'a');

/** The fields to copy from the report that is deleted: those chosen from it that differ. */
export const fieldsToTake = (rows, choices, keepSide) =>
  rows.filter((row) => !row.same && choices[row.field] !== keepSide).map((row) => row.field);

const Value = ({ field, value }) => {
  const { t } = useTranslation('editor');

  if (value === null || value === undefined) {
    return <span className="text-gray-400 italic">{t('Empty')}</span>;
  }

  if (field === 'text') {
    return (
      <>
        <div className="max-h-48 overflow-y-auto whitespace-pre-wrap text-xs border rounded p-2 bg-white">
          {value}
        </div>
        <div className="text-xs text-gray-600 mt-1">
          {t('{{count}} characters', { count: value.length })}
        </div>
      </>
    );
  }

  if (field === 'url') {
    return (
      <a href={value} target="_blank" rel="noreferrer" className="break-all">
        {value}
      </a>
    );
  }

  if (field === 'is_incident_report') {
    return value === 'false' ? t('Issue report') : t('Incident report');
  }

  return <span className="break-words">{value}</span>;
};

const ReportMergeModal = ({ pair, onClose, onMerged }) => {
  const { t } = useTranslation('editor');

  const labels = useFieldLabels();

  const problemLabels = useProblemLabels();

  const { data, loading, error } = useQuery(EDITOR_REPORT_MERGE_PREVIEW, {
    variables: { report_number: pair?.a, other_report_number: pair?.b },
    skip: !pair,
    fetchPolicy: 'network-only',
  });

  const [merge] = useMutation(EDITOR_MERGE_REPORTS);

  const { run, running } = useEditorAction();

  const preview = data?.editorReportMergePreview;

  const sides = useMemo(
    () => (preview?.a && preview?.b ? { a: preview.a, b: preview.b } : null),
    [preview]
  );

  const rows = useMemo(() => {
    if (!sides) return [];

    return sides.a.fields.map(({ field, value }) => {
      const other = sides.b.fields.find((f) => f.field === field)?.value ?? null;

      return { field, a: value, b: other, same: (value ?? null) === other };
    });
  }, [sides]);

  const [keepSide, setKeepSide] = useState('a');

  const [choices, setChoices] = useState({});

  // Each new pair starts from the report with the longer text, for the number and every field.
  useEffect(() => {
    if (sides) {
      const winner = defaultWinner(sides.a, sides.b);

      setKeepSide(winner);
      setChoices(Object.fromEntries(sides.a.fields.map(({ field }) => [field, winner])));
    }
  }, [sides?.a.report_number, sides?.b.report_number]);

  const chooseAll = (side) =>
    setChoices(Object.fromEntries(rows.map(({ field }) => [field, side])));

  const keep = sides?.[keepSide];

  const discard = sides?.[keepSide === 'a' ? 'b' : 'a'];

  const take = sides ? fieldsToTake(rows, choices, keepSide) : [];

  const incidentsAfter = sides
    ? [...new Set([...sides.a.incident_ids, ...sides.b.incident_ids])].sort((x, y) => x - y)
    : [];

  const takesTitle = take.includes('title');

  const takesText = take.includes('text');

  const problems = preview?.problems || [];

  const doMerge = async () => {
    const result = await run(
      'merge-reports',
      () =>
        merge({
          variables: {
            keep_report_number: keep.report_number,
            discard_report_number: discard.report_number,
            take_from_discarded: take,
          },
        }),
      t(
        'Merged report {{discard}} into report {{keep}}. It can be undone under “Merge or split”.',
        { discard: discard.report_number, keep: keep.report_number }
      )
    );

    if (result) onMerged();
  };

  const header = (side) => {
    const report = sides[side];

    return (
      <th key={side} className="px-3 py-2 align-top w-[42%]">
        <div className="normal-case text-sm font-semibold text-gray-900">
          <ReportLink id={report.report_number} />{' '}
          <span className="font-normal">
            {t('in incidents')}{' '}
            {report.incident_ids.map((id) => (
              <span key={id} className="mr-1">
                <IncidentLink id={id} />
              </span>
            ))}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-2 normal-case font-normal">
          <EditorRadio
            id={`keep-${side}`}
            name="keep-report"
            checked={keepSide === side}
            onChange={() => setKeepSide(side)}
            data-cy={`keep-report-${side}`}
          />
          <Label htmlFor={`keep-${side}`} className="font-normal">
            {t('Keep this report number')}
          </Label>
        </div>
        <Button
          size="xs"
          color="gray"
          className="mt-2 normal-case"
          onClick={() => chooseAll(side)}
          data-cy={`choose-all-${side}`}
        >
          {t('Use all of its values')}
        </Button>
      </th>
    );
  };

  const cell = (row, side) => {
    const chosen = choices[row.field] === side;

    const id = `merge-${row.field}-${side}`;

    return (
      <td
        key={side}
        className={`px-3 py-2 align-top ${chosen ? 'bg-blue-50' : ''}`}
        data-cy={`merge-cell-${row.field}-${side}`}
      >
        <div className="flex items-start gap-2">
          <EditorRadio
            id={id}
            name={`merge-${row.field}`}
            className="mt-1"
            checked={chosen}
            onChange={() => setChoices({ ...choices, [row.field]: side })}
          />
          <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
            <Value field={row.field} value={row[side]} />
          </label>
        </div>
      </td>
    );
  };

  return (
    <Modal show={!!pair} onClose={onClose} size="7xl" data-cy="report-merge-modal">
      <Modal.Header>
        {pair
          ? t('Compare reports {{a}} and {{b}}', { a: pair.a, b: pair.b })
          : t('Compare reports')}
      </Modal.Header>
      <Modal.Body>
        <QueryError error={error} />
        {loading && !preview && <Loading />}
        {sides && (
          <>
            <p className="text-sm text-gray-600 mt-0">
              {t(
                'Choose the value to keep for each field that differs, and which report number to keep. The other report is deleted, and the kept report takes its place in every incident.'
              )}
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left text-gray-700" data-cy="report-diff">
                <thead className="text-xs uppercase bg-gray-50 text-gray-700">
                  <tr>
                    <th className="px-3 py-2 align-top w-[16%]">{t('Field')}</th>
                    {header('a')}
                    {header('b')}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.field} className="border-b" data-cy={`diff-row-${row.field}`}>
                      <th scope="row" className="px-3 py-2 align-top font-medium whitespace-nowrap">
                        {labels[row.field] || row.field}
                        {!row.same && (
                          <div className="text-xs font-normal text-blue-700">{t('Differs')}</div>
                        )}
                      </th>
                      {row.same ? (
                        <td colSpan={2} className="px-3 py-2 align-top text-gray-600">
                          <Value field={row.field} value={row.a} />{' '}
                          <span className="text-xs text-gray-500">({t('same in both')})</span>
                        </td>
                      ) : (
                        <>
                          {cell(row, 'a')}
                          {cell(row, 'b')}
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="text-sm mt-4 mb-0" data-cy="report-merge-summary">
              <li>
                {t('Report {{discard}} will be deleted.', { discard: discard.report_number })}
              </li>
              <li>
                {t('Report {{keep}} will be in incidents', { keep: keep.report_number })}{' '}
                {incidentsAfter.map((id) => (
                  <span key={id} className="mr-1">
                    <IncidentLink id={id} />
                  </span>
                ))}
              </li>
              <li>
                {take.length
                  ? t('Values taken from report {{discard}}: {{fields}}', {
                      discard: discard.report_number,
                      fields: take.map((field) => labels[field] || field).join(', '),
                    })
                  : t('Report {{keep}} keeps all its own values.', { keep: keep.report_number })}
              </li>
              {discard.classifications.length > 0 && (
                <li>
                  {t('Classifications moved to report {{keep}}: {{namespaces}}', {
                    keep: keep.report_number,
                    namespaces: discard.classifications.join(', '),
                  })}
                </li>
              )}
              {(takesTitle || takesText) && keep.translations.length > 0 && (
                <li>
                  {takesTitle && takesText
                    ? t('Its translations are replaced by those of report {{discard}}.', {
                        discard: discard.report_number,
                      })
                    : t('Its translations will be redone.')}
                </li>
              )}
            </ul>
            {problems.length > 0 && (
              <ul className="text-red-700 text-sm mt-3 mb-0" data-cy="report-merge-problems">
                {problems.map((problem) => (
                  <li key={problem}>{problemLabels[problem] || problem}</li>
                ))}
              </ul>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button
          onClick={doMerge}
          disabled={!sides || problems.length > 0 || !!running}
          data-cy="merge-reports-button"
        >
          {keep
            ? t('Merge into report {{keep}}', { keep: keep.report_number })
            : t('Merge reports')}
        </Button>
        <Button color="gray" onClick={onClose}>
          {t('Cancel')}
        </Button>
      </Modal.Footer>
    </Modal>
  );
};

export default ReportMergeModal;
