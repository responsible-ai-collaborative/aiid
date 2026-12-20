import { expect } from '@playwright/test';
import { test } from '../../utils';
import { VIEW_TYPES, hitText, hitTitle } from '../../../src/utils/discover';

// SEE: src/utils/discover.js, Sentry AIID-5J
const report = { title: 'Report title', text: 'Report text' };

const incidentReport = {
  ...report,
  incident_title: 'Incident title',
  incident_description: 'Incident description',
};

test('Shows the incident title and description in the incidents view', async () => {
  expect(hitTitle(incidentReport, VIEW_TYPES.INCIDENTS)).toBe('Incident title');
  expect(hitText(incidentReport, VIEW_TYPES.INCIDENTS)).toBe('Incident description');
});

test("Shows the report's own title and text in the reports view", async () => {
  expect(hitTitle(incidentReport, VIEW_TYPES.REPORTS)).toBe('Report title');
  expect(hitText(incidentReport, VIEW_TYPES.REPORTS)).toBe('Report text');
});

test("Falls back to the report's own for a report outside any incident", async () => {
  expect(hitTitle(report, VIEW_TYPES.INCIDENTS)).toBe('Report title');
  expect(hitText(report, VIEW_TYPES.INCIDENTS)).toBe('Report text');
});

test('Always returns a string', async () => {
  expect(hitText({}, VIEW_TYPES.INCIDENTS)).toBe('');
  expect(hitText({}, VIEW_TYPES.REPORTS)).toBe('');
  expect(hitTitle({}, VIEW_TYPES.INCIDENTS)).toBe('');
});
