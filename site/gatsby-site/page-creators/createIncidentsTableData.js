const fs = require('fs');

const path = require('path');

// The Reports and Issue Reports tables of /apps/incidents, written as files the page fetches when
// one of them is opened. They were part of the page's data, so every visitor, in each language,
// downloaded both (about 3.8 MB) with the Incidents table (SEE: src/pages/apps/incidents.js).
// Written while pages are created, so `gatsby develop`, which serves public/, has them too.
const INCIDENTS_TABLE_DATA_PATH = '/data/incidents-table';

const createIncidentsTableData = async (
  graphql,
  createPage,
  { reporter, publicDir = path.resolve('public') }
) => {
  const { data } = await graphql(`
    {
      reports: allMongodbAiidprodIncidents(
        filter: { reports: { elemMatch: { is_incident_report: { eq: true } } } }
        sort: { reports: { report_number: DESC } }
      ) {
        nodes {
          incident_id
          reports {
            report_number
            title
            authors
            date_modified
            date_published
            date_submitted
            flag
            language
            submitters
            is_incident_report
          }
        }
      }

      issueReports: allMongodbAiidprodReports(
        filter: { is_incident_report: { eq: false } }
        sort: { report_number: DESC }
      ) {
        nodes {
          report_number
          title
          authors
          date_modified
          date_published
          date_submitted
          flag
          language
          submitters
          is_incident_report
        }
      }
    }
  `);

  const directory = path.join(publicDir, INCIDENTS_TABLE_DATA_PATH);

  fs.mkdirSync(directory, { recursive: true });

  // Named after the page's views: reports.json, issueReports.json
  for (const [view, table] of Object.entries(data)) {
    fs.writeFileSync(path.join(directory, `${view}.json`), JSON.stringify(table));
  }

  reporter.info(`[incidents table] wrote ${Object.keys(data).join(', ')} to public/data`);
};

module.exports = createIncidentsTableData;
