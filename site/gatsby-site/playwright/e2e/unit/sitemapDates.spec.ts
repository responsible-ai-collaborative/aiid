import { expect } from '@playwright/test';
import { sitemapDates } from '../../../src/utils/sitemapDates';
import { test } from '../../utils';

const now = new Date('2026-06-01T00:00:00Z');

const lastmodFor = sitemapDates({
  languages: ['en', 'es', 'fr', 'ja'],
  now,
  incidents: [
    {
      incident_id: 1,
      date_modified: '2024-01-01T00:00:00Z',
      reports: [
        { date_modified: null, date_submitted: '2025-03-04' },
        { date_modified: '2023-01-01T00:00:00Z', date_submitted: '2022-01-01' },
      ],
    },
    { incident_id: 2, date_modified: null, reports: [] },
    {
      incident_id: 3,
      date_modified: '2030-01-01T00:00:00Z',
      reports: [{ date_submitted: 'nonsense' }],
    },
  ],
  reports: [
    { report_number: 10, date_modified: '2024-05-06T07:08:09Z', date_submitted: '2020-01-01' },
    { report_number: 11, date_modified: null, date_submitted: '2021-02-03' },
  ],
});

test.describe('Sitemap dates', () => {
  test('Should date an incident page by the latest change to it or its reports', async () => {
    expect(lastmodFor('/cite/1/')).toBe('2025-03-04T00:00:00.000Z');
    expect(lastmodFor('/es/cite/1/')).toBe('2025-03-04T00:00:00.000Z');
    expect(lastmodFor('/ja/cite/1')).toBe('2025-03-04T00:00:00.000Z');
  });

  test('Should date a report page by its last change, or its submission', async () => {
    expect(lastmodFor('/reports/10/')).toBe('2024-05-06T07:08:09.000Z');
    expect(lastmodFor('/fr/reports/11/')).toBe('2021-02-03T00:00:00.000Z');
  });

  test('Should leave a page undated without a usable date', async () => {
    expect(lastmodFor('/cite/2/')).toBeUndefined(); // no dates
    expect(lastmodFor('/cite/3/')).toBeUndefined(); // future and unparseable dates
    expect(lastmodFor('/cite/999/')).toBeUndefined(); // unknown incident
    expect(lastmodFor('/cite/1/edit/')).toBeUndefined();
    expect(lastmodFor('/de/cite/1/')).toBeUndefined();
    expect(lastmodFor('/about/')).toBeUndefined();
  });
});
