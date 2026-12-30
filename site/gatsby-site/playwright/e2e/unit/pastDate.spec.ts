import { expect } from '@playwright/test';
import { isPastDate, latestDateOnEarth } from '../../../src/utils/date';
import { test } from '../../utils';

test.describe('isPastDate', () => {
  test('Allows dates up to today where it is latest on Earth (UTC+14)', () => {
    // 20:00 on Jan 1 in Los Angeles is already 18:00 on Jan 2 in Kiritimati.
    expect(latestDateOnEarth(new Date('2026-01-02T04:00:00Z'))).toBe('2026-01-02');

    expect(latestDateOnEarth(new Date('2026-01-01T09:59:59Z'))).toBe('2026-01-01');

    expect(latestDateOnEarth(new Date('2026-01-01T10:00:00Z'))).toBe('2026-01-02');
  });

  test('Accepts a report dated tomorrow in a time zone ahead, and refuses later dates', () => {
    const latest = latestDateOnEarth();

    const dayAfter = new Date(new Date(latest).getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    expect(isPastDate.test('2020-01-01')).toBe(true);

    expect(isPastDate.test(latest)).toBe(true);

    expect(isPastDate.test(dayAfter)).toBe(false);

    expect(isPastDate.test('not a date')).toBe(false);
  });
});
