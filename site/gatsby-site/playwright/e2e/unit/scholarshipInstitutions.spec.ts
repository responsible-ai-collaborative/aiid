import { expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import institutions from '../../../src/components/landing/scholarshipInstitutions';
import { test } from '../../utils';

const logoDirectory = path.join(__dirname, '../../../static/images/universities');

test.describe('Scholarship on the landing page', () => {
  test('Should have a logo file for every institution', async () => {
    for (const { name, logo } of institutions) {
      expect(fs.existsSync(path.join(logoDirectory, logo)), `${name}: ${logo}`).toBe(true);
    }
  });

  test('Should keep no logo that is not shown', async () => {
    const shown = new Set(institutions.map(({ logo }) => logo));

    expect(fs.readdirSync(logoDirectory).filter((file) => !shown.has(file))).toEqual([]);
  });

  test('Should list each institution once, with its counts', async () => {
    const names = institutions.map(({ name }) => name);

    expect(new Set(names).size).toBe(names.length);

    for (const { name, works, authors } of institutions) {
      expect(Number.isInteger(works) && works > 0, name).toBe(true);
      expect(Number.isInteger(authors) && authors > 0, name).toBe(true);
    }
  });

  test('Should link each institution to its own site', async () => {
    const sites = institutions.map(({ href }) => href);

    expect(new Set(sites).size).toBe(sites.length);

    for (const { name, href } of institutions) {
      expect(href, name).toMatch(/^https:\/\/[^/]+\//);
    }
  });

  test('Should sort by works, then authors', async () => {
    const sorted = [...institutions].sort((a, b) => b.works - a.works || b.authors - a.authors);

    expect(institutions.map(({ name }) => name)).toEqual(sorted.map(({ name }) => name));
  });
});
