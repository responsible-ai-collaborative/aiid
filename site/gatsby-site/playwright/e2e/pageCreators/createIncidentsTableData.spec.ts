import sinon from 'sinon';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { expect } from '@playwright/test';
import createIncidentsTableData from '../../../page-creators/createIncidentsTableData';
import { test } from '../../utils';

test.describe('createIncidentsTableData', () => {
  test('Should write the Reports and Issue Reports tables as files named after their views', async () => {
    const data = {
      reports: { nodes: [{ incident_id: 1, reports: [{ report_number: 2, title: 'Report 2' }] }] },
      issueReports: { nodes: [{ report_number: 3, title: 'Issue 3' }] },
    };

    const graphql = sinon.stub().resolves({ data });

    const publicDir = fs.mkdtempSync(path.join(os.tmpdir(), 'incidents-table-'));

    await createIncidentsTableData(graphql, sinon.spy(), {
      reporter: { info: sinon.spy() },
      publicDir,
    });

    const read = (view: string) =>
      JSON.parse(
        fs.readFileSync(path.join(publicDir, 'data/incidents-table', `${view}.json`), 'utf8')
      );

    expect(read('reports')).toEqual(data.reports);
    expect(read('issueReports')).toEqual(data.issueReports);

    fs.rmSync(publicDir, { recursive: true });
  });
});
