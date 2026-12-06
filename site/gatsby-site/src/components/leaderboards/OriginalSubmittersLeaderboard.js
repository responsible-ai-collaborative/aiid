import React from 'react';
import { useStaticQuery, graphql } from 'gatsby';
import { Leaderboard } from './Leaderboard';

const OriginalSubmitersLeaderboard = ({ limit = 0, className = '' }) => {
  const {
    allMongodbAiidprodIncidents: { nodes: incidents },
  } = useStaticQuery(graphql`
    {
      allMongodbAiidprodIncidents(
        filter: { reports: { elemMatch: { is_incident_report: { eq: true } } } }
        sort: { reports: { date_submitted: ASC } }
      ) {
        nodes {
          incident_id
          reports {
            report_number
            submitters
            date_submitted
            is_incident_report
          }
        }
      }
    }
  `);

  const submitters = {};

  // These lookups replace searches nested inside the loops below, which made this board take
  // about half a second to compute on every render. SEE: #4047
  const allReports = incidents.flatMap((incident) => incident.reports);

  // A report linked to several incidents appears once per incident; count its last appearance.
  const lastIndexByReportNumber = new Map();

  allReports.forEach((report, index) => {
    if (report.is_incident_report) {
      lastIndexByReportNumber.set(report.report_number, index);
    }
  });

  // The first incident, in query order, that lists each report.
  const incidentByReportNumber = new Map();

  for (const incident of incidents) {
    for (const report of incident.reports) {
      if (!incidentByReportNumber.has(report.report_number)) {
        incidentByReportNumber.set(report.report_number, incident);
      }
    }
  }

  const creditedIncidents = new Set();

  allReports.forEach((report, index) => {
    if (lastIndexByReportNumber.get(report.report_number) !== index) {
      return;
    }

    const incident = incidentByReportNumber.get(report.report_number);

    const {
      submitters: [submitter],
    } = report;

    if (!creditedIncidents.has(incident.incident_id)) {
      creditedIncidents.add(incident.incident_id);

      if (!submitters[submitter]) {
        submitters[submitter] = 0;
      }
      submitters[submitter]++;
    }
  });

  const hash = {};

  for (const submitter in submitters) {
    hash[submitter] = { fieldValue: submitter, totalCount: submitters[submitter] };
  }

  return (
    <Leaderboard
      dataHash={hash}
      leaderboard={{
        attribute: 'submitters',
        title: 'New Incidents Contributed',
      }}
      limit={limit}
      className={className}
    />
  );
};

export default OriginalSubmitersLeaderboard;
