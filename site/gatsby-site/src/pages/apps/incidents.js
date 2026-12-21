import React, { useEffect, useState } from 'react';
import IncidentsTable from '../../components/incidents/IncidentsTable';
import { FIND_INCIDENTS_TABLE } from '../../graphql/incidents';
import { useQuery } from '@apollo/client';
import { Trans, useTranslation } from 'react-i18next';
import HeadContent from '../../components/HeadContent';
import ListSkeleton from 'elements/Skeletons/List';
import { graphql } from 'gatsby';
import { makeEntitiesHash } from 'utils/entities';
import { Button } from 'flowbite-react';
import ReportsTable from 'components/reports/ReportsTable';
import { FIND_REPORTS_TABLE } from '../../graphql/reports';
import { useQueryParam } from 'use-query-params';
import useApiAccess from 'hooks/useApiAccess';

const IncidentsPage = ({ data, ...props }) => {
  // The tables themselves are rendered from the build-time data in `data`, not from
  // the API, so this page stays fully readable without a login. Only the "Show Live
  // data" toggle needs one, and that is gated where it is offered — in
  // `IncidentsTable` / `ReportsTable` — rather than over the whole page.
  // SEE: server/apiAccess.ts
  const { hasApiAccess } = useApiAccess();

  const [view] = useQueryParam('view');

  const [incidentsData, setIncidentsData] = useState(null);

  const [issueReportsData, setIssueReportsData] = useState(null);

  const [reportsData, setReportsData] = useState(null);

  const [isLiveData, setIsLiveData] = useState(false);

  const [selectedView, setSelectedView] = useState(null);

  // The Reports and Issue Reports tables are fetched when opened, not with the page
  // (SEE: page-creators/createIncidentsTableData.js). `reports` is also needed for live
  // reports, to link each one to its incident.
  const [tables, setTables] = useState({});

  const [tableErrors, setTableErrors] = useState({});

  useEffect(() => {
    if (
      !['reports', 'issueReports'].includes(selectedView) ||
      tables[selectedView] ||
      tableErrors[selectedView]
    ) {
      return;
    }

    let cancelled = false;

    fetch(`/data/incidents-table/${selectedView}.json`)
      .then((response) => {
        if (!response.ok) throw new Error(`${response.status} ${response.url}`);
        return response.json();
      })
      .then((table) => {
        if (!cancelled) setTables((tables) => ({ ...tables, [selectedView]: table }));
      })
      .catch((error) => {
        console.error(error);
        if (!cancelled) setTableErrors((errors) => ({ ...errors, [selectedView]: error }));
      });

    return () => {
      cancelled = true;
    };
  }, [selectedView, tables, tableErrors]);

  // Live queries are only fetched on demand: they are expensive, and the static
  // build-time data is used unless the user enables the "Show Live data" toggle.
  const { data: incidents, loading: incidentsLoading } = useQuery(FIND_INCIDENTS_TABLE, {
    skip: !hasApiAccess || !isLiveData || selectedView !== 'incidents',
  });

  const { data: reports, loading: reportsLoading } = useQuery(FIND_REPORTS_TABLE, {
    variables: {
      filter: {
        is_incident_report: { EQ: true },
      },
    },
    skip: !hasApiAccess || !isLiveData || selectedView !== 'reports',
  });

  const { data: issueReports, loading: issueReportsLoading } = useQuery(FIND_REPORTS_TABLE, {
    variables: {
      filter: {
        is_incident_report: { EQ: false },
      },
    },
    skip: !hasApiAccess || !isLiveData || selectedView !== 'issueReports',
  });

  useEffect(() => {
    if (view) {
      setSelectedView(view);
    } else {
      setSelectedView('incidents');
    }
  }, [view]);

  useEffect(() => {
    switch (selectedView) {
      case 'incidents':
        if (isLiveData && incidents) {
          setIncidentsData(incidents.incidents);
        } else if (data?.incidents?.nodes) {
          const entitiesHash = makeEntitiesHash(data?.entities?.nodes);

          const processedIncidents = data.incidents.nodes.map((incident) => ({
            ...incident,
            AllegedDeployerOfAISystem: incident.Alleged_deployer_of_AI_system.map(
              (id) => entitiesHash[id]
            ),
            AllegedDeveloperOfAISystem: incident.Alleged_developer_of_AI_system.map(
              (id) => entitiesHash[id]
            ),
            AllegedHarmedOrNearlyHarmedParties:
              incident.Alleged_harmed_or_nearly_harmed_parties.map((id) => entitiesHash[id]),
            implicated_systems: incident.implicated_systems.map((id) => entitiesHash[id]),
          }));

          setIncidentsData(processedIncidents);
        }
        break;
      case 'issueReports':
        if (isLiveData && issueReports) {
          setIssueReportsData(transformReports(issueReports.reports));
        } else if (tables.issueReports?.nodes) {
          setIssueReportsData(transformReports(tables.issueReports.nodes));
        }
        break;

      case 'reports':
        if (isLiveData && reports && !reportsLoading && tables.reports) {
          setReportsData(transformReports(reports.reports));
        } else if (!isLiveData && tables.reports?.nodes) {
          setReportsData(transformReports(tables.reports.nodes));
        }
        break;
      default:
    }
  }, [isLiveData, incidents, reports, issueReports, data, tables, selectedView, reportsLoading]);

  function transformReports(reports) {
    let reportsData = reports;

    // Since we don't currently have report pages for reports, we need to add the incident_id to the reports to create the correct link /cite/:incident_id#r:report_number
    if (selectedView === 'reports') {
      const incidents = tables.reports.nodes;

      if (isLiveData) {
        if (incidents) {
          const reportToIncidentMap = [];

          incidents.forEach((incident) => {
            incident.reports.forEach((report) => {
              reportToIncidentMap[report.report_number] = incident.incident_id;
            });
          });
          const updatedReports = reports.map((report) => ({
            ...report,
            incident_id: reportToIncidentMap[report.report_number],
          }));

          reportsData = updatedReports;
        } else {
          reportsData = reports;
        }
      } else {
        // Adds the incident_id to reports in order to create the correct link /cite/:incident_id#r:report_number
        const reportsMap = new Map();

        reports.forEach((incident) => {
          incident.reports.forEach((report) => {
            if (!reportsMap.has(report.report_number) && report.is_incident_report) {
              reportsMap.set(report.report_number, {
                ...report,
                incident_id: incident.incident_id,
              });
            }
          });
        });

        const flattenReports = Array.from(reportsMap.values()).sort(
          (a, b) => b.report_number - a.report_number
        );

        reportsData = flattenReports;
      }
    }

    return reportsData.map((report) => ({
      ...report,
      flag: report.flag ? 'Yes' : 'No',
      is_incident_report: report.is_incident_report ? 'No' : 'Yes',
    }));
  }

  return (
    <div className="w-full" {...props}>
      <div>
        <Button.Group className="mb-4" data-cy="table-view">
          <Button
            color={`${selectedView === 'incidents' ? 'dark' : 'gray'}`}
            onClick={() => {
              setSelectedView('incidents');
              const url = new URL(window.location);

              url.searchParams.set('view', 'incidents');
              window.history.replaceState({}, '', url);
            }}
          >
            Incidents
          </Button>
          <Button
            className={`rounded-none`}
            color={`${selectedView === 'issueReports' ? 'dark' : 'gray'}`}
            onClick={() => {
              setSelectedView('issueReports');
              const url = new URL(window.location);

              url.searchParams.set('view', 'issueReports');
              window.history.replaceState({}, '', url);
            }}
          >
            Issue Reports
          </Button>
          <Button
            color={`${selectedView === 'reports' ? 'dark' : 'gray'}`}
            onClick={() => {
              setSelectedView('reports');
              const url = new URL(window.location);

              url.searchParams.set('view', 'reports');
              window.history.replaceState({}, '', url);
            }}
          >
            Reports
          </Button>
        </Button.Group>
        {tableErrors[selectedView] && (
          <p className="px-3 text-red-700" data-cy="table-error">
            <Trans>Could not load this table. Reload the page to try again.</Trans>
          </p>
        )}
        {selectedView === 'incidents' && (
          <>
            {(incidentsData && !isLiveData) ||
            (incidentsData && isLiveData && !incidentsLoading) ? (
              <div className="overflow-x-auto">
                <IncidentsTable
                  data={incidentsData}
                  isLiveData={isLiveData}
                  setIsLiveData={setIsLiveData}
                />
              </div>
            ) : (
              <div className="px-3">
                <ListSkeleton />
              </div>
            )}
          </>
        )}
        {selectedView === 'issueReports' && !tableErrors.issueReports && (
          <>
            {(issueReportsData && !isLiveData) ||
            (issueReportsData && isLiveData && !issueReportsLoading) ? (
              <div className="overflow-x-auto">
                <ReportsTable
                  data={issueReportsData}
                  isLiveData={isLiveData}
                  setIsLiveData={setIsLiveData}
                />
              </div>
            ) : (
              <div className="px-3">
                <ListSkeleton />
              </div>
            )}
          </>
        )}
        {selectedView === 'reports' && !tableErrors.reports && (
          <>
            {(reportsData && !isLiveData) || (reportsData && isLiveData && !reportsLoading) ? (
              <div className="overflow-x-auto">
                <ReportsTable
                  data={reportsData}
                  isLiveData={isLiveData}
                  setIsLiveData={setIsLiveData}
                />
              </div>
            ) : (
              <div className="px-3">
                <ListSkeleton />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export const Head = (props) => {
  const {
    location: { pathname },
  } = props;

  const { t } = useTranslation();

  const metaTitle = t('Incidents');

  const metaDescription = t('AIID incidents list');

  return <HeadContent path={pathname} metaTitle={metaTitle} metaDescription={metaDescription} />;
};

export const query = graphql`
  query IncidentsPageQuery {
    incidents: allMongodbAiidprodIncidents {
      nodes {
        incident_id
        title
        description
        date
        Alleged_deployer_of_AI_system
        Alleged_developer_of_AI_system
        Alleged_harmed_or_nearly_harmed_parties
        implicated_systems
      }
    }
    entities: allMongodbAiidprodEntities {
      nodes {
        id: entity_id
        name
      }
    }
  }
`;

export default IncidentsPage;
