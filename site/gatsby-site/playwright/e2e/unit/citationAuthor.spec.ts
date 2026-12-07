import { expect } from '@playwright/test';
import { getCitationAuthor } from '../../../src/utils/cite';
import { test } from '../../utils';

test.describe('getCitationAuthor', () => {
  test('Credits the first submitter of the earliest submitted report', () => {
    const reports = [
      { epoch_date_submitted: 300, submitters: ['Later Person'] },
      { epoch_date_submitted: 100, submitters: ['Ada Lovelace', 'Second Submitter'] },
      { epoch_date_submitted: 200, submitters: ['Middle Person'] },
    ];

    expect(getCitationAuthor(reports)).toBe('Lovelace, Ada');
  });

  test('Leaves the author empty for an incident with no reports', () => {
    expect(getCitationAuthor([])).toBe('');
    expect(getCitationAuthor(undefined)).toBe('');
  });

  test('Leaves the author empty when the earliest report names no submitter', () => {
    expect(getCitationAuthor([{ epoch_date_submitted: 100, submitters: [] }])).toBe('');
    expect(getCitationAuthor([{ epoch_date_submitted: 100 }])).toBe('');
  });

  test('Does not reorder the reports it is given', () => {
    const reports = [
      { epoch_date_submitted: 2, submitters: ['B B'] },
      { epoch_date_submitted: 1, submitters: ['A A'] },
    ];

    getCitationAuthor(reports);

    expect(reports.map((r) => r.epoch_date_submitted)).toEqual([2, 1]);
  });
});
