import React, { useEffect, useState } from 'react';
import { Spinner } from 'flowbite-react';
import { Trans } from 'react-i18next';
import { useQuery } from '@apollo/client';
import { FIND_FULL_INCIDENT } from '../../../graphql/incidents';
import CiteDynamicTemplate from 'templates/citeDynamicTemplate';
import { useLocalization } from 'plugins/gatsby-theme-i18n';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';
import useAllEntities from 'hooks/useAllEntities';
import useResponseReports from 'hooks/useResponseReports';
import useTaxa from 'hooks/useTaxa';

// The page for an incident that has no statically built page yet: /cite/<id>/ redirects here
// until the next build (SEE: gatsby-node.js). It lives under /cite/new/ because a client-only
// route at /cite/:id would cover every built incident page, and Gatsby lists each page a route
// covers in app.js.
function CiteDynamicPage(props) {
  const {
    params: { id: incident_id },
  } = props;

  const allMongodbAiidprodTaxa = useTaxa();

  const entitiesData = useAllEntities();

  const responses = useResponseReports();

  const {
    config: availableLanguages,
    locale,
    defaultLang,
    prefixDefault,
    localizedPath,
  } = useLocalization();

  // The incident's usual address, used for share links and to leave this page once it is built
  const incidentPath = localizedPath({
    defaultLang,
    prefixDefault,
    locale,
    path: `/cite/${incident_id}/`,
  });

  useEffect(() => {
    // A built page answers 200; until then the address redirects back here
    fetch(incidentPath, { method: 'HEAD', redirect: 'manual' })
      .then((response) => {
        if (response.ok) {
          window.location.replace(incidentPath);
        }
      })
      .catch(() => {});
  }, [incidentPath]);

  const nlp_similar_incidents = [];

  const editor_similar_incidents = [];

  const editor_dissimilar_incidents = [];

  const [incident, setIncident] = useState(null);

  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  // This route is the client-rendered fallback for incidents that have no
  // statically built page yet, so it reads the incident from the API and needs a
  // login. SEE: server/apiAccess.ts
  const { data: incidentData, loading } = useQuery(FIND_FULL_INCIDENT, {
    variables: {
      filter: { incident_id: { EQ: parseInt(incident_id) } },
      translationLanguages: availableLanguages.filter((c) => c.code !== 'en').map((c) => c.code), // Exclude English since it's the default language
    },
    skip: !hasApiAccess,
  });

  useEffect(() => {
    if (incidentData?.incident) {
      const incidentTemp = { ...incidentData.incident };

      setIncident(incidentTemp);
    }
  }, [incidentData]);

  return (
    <div {...props}>
      {apiAccessLoading || loading ? (
        <Spinner />
      ) : !hasApiAccess ? (
        // Checked before the "not found" branch, which would otherwise report a
        // missing incident when the request was simply never made.
        <ApiLoginRequired />
      ) : incident ? (
        <CiteDynamicTemplate
          allMongodbAiidprodTaxa={allMongodbAiidprodTaxa}
          entitiesData={entitiesData}
          incident_id={incident.incident_id}
          responses={responses}
          nlp_similar_incidents={nlp_similar_incidents}
          editor_similar_incidents={editor_similar_incidents}
          editor_dissimilar_incidents={editor_dissimilar_incidents}
          locationPathName={incidentPath}
        />
      ) : (
        <Trans>Incident {{ incident_id }} not found</Trans>
      )}
    </div>
  );
}

export default CiteDynamicPage;
