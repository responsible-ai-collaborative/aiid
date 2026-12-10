import { expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import coverage from '../../../src/components/landing/journalismCoverage';
import { test } from '../../utils';

const logoDirectory = path.join(__dirname, '../../../static/images/news');

test.describe('Journalism on the landing page', () => {
  test('Should have a logo file for every outlet', async () => {
    for (const { outlet, logo } of coverage) {
      expect(fs.existsSync(path.join(logoDirectory, logo)), `${outlet}: ${logo}`).toBe(true);
    }
  });

  test('Should keep no logo that is not shown', async () => {
    const shown = new Set(coverage.map(({ logo }) => logo));

    expect(fs.readdirSync(logoDirectory).filter((file) => !shown.has(file))).toEqual([]);
  });

  test('Should list each outlet once, with a dated piece', async () => {
    const outlets = coverage.map(({ outlet }) => outlet);

    expect(new Set(outlets).size).toBe(outlets.length);

    for (const { outlet, title, date, href } of coverage) {
      expect(title, outlet).not.toBe('');
      expect(date, outlet).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(href, outlet).toMatch(/^https:\/\//);
    }
  });

  test('Should list each part newest first', async () => {
    const about = coverage.findIndex(({ outlet }) => outlet === 'VICE');

    const parts = [coverage.slice(0, about + 1), coverage.slice(about + 1)];

    for (const part of parts) {
      const dates = part.map(({ date }) => date);

      expect(dates).toEqual([...dates].sort().reverse());
    }
  });
});
