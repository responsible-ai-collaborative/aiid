import React, { useState } from 'react';
import { CloudinaryImage } from '@cloudinary/base';
import { useLocalization } from 'plugins/gatsby-theme-i18n';
import { graphql } from 'gatsby';
import HeadContent from 'components/HeadContent';
import IncidentStructuredData from 'components/IncidentStructuredData';
import {
  getTranslatedReports,
  sortIncidentsByDatePublished,
  getTranslatedIncident,
} from 'utils/cite';
import { computeEntities, RESPONSE_TAG } from 'utils/entities';
import config from '../../config';
import { isCompleteReport } from 'utils/variants';
import CiteTemplate from './citeTemplate';
import CiteDynamicTemplate from './citeDynamicTemplate';
import { useTranslation } from 'react-i18next';
import useResponseReports from 'hooks/useResponseReports';
import useTaxa from 'hooks/useTaxa';
import { isRealPublicID } from 'utils/cloudinary';

function CitePage(props) {
  const {
    pageContext: {
      nextIncident,
      prevIncident,
      nlp_similar_incidents,
      editor_similar_incidents,
      editor_dissimilar_incidents,
      linkRecords,
    },
    data: {
      allMongodbAiidprodClassifications,
      allMongodbAiidprodReports,
      allMongodbTranslationsReports,
      incident,
      incidentTranslation,
      entityNames: entitiesData,
    },
  } = props;

  // Shared by every incident page, so these come from static queries that
  // Gatsby stores once instead of inside each page's page-data.json.
  const allMongodbAiidprodTaxa = useTaxa();

  const responses = useResponseReports();

  const translation = incidentTranslation?.nodes.length > 0 ? incidentTranslation.nodes[0] : null;

  const incidentData = getTranslatedIncident(incident, translation);

  const [isLiveData, setIsLiveData] = useState(false);

  const { locale: language } = useLocalization();

  const { t } = useTranslation();

  // meta tags

  const incidentTitle = `${t('Incident')} ${incidentData.incident_id}: ${incidentData.title}`;

  const incidentReports = getTranslatedReports({
    allMongodbAiidprodReports,
    translations: { [language]: allMongodbTranslationsReports },
    language,
  });

  const sortedIncidentReports = sortIncidentsByDatePublished(incidentReports);

  const sortedReports = sortedIncidentReports.filter((report) => isCompleteReport(report));

  const timeline = sortedReports.map(
    ({ date_published, title, mongodb_id, report_number, tags }) => ({
      date_published,
      title,
      mongodb_id,
      report_number,
      isResponse: tags && tags.includes(RESPONSE_TAG),
    })
  );

  timeline.push({
    date_published: incidentData.date,
    title: 'Incident Occurrence',
    mongodb_id: 0,
    isOccurrence: true,
  });

  const variants = sortedIncidentReports.filter((report) => !isCompleteReport(report));

  const entities = computeEntities({
    incidents: [incidentData],
    entities: entitiesData.nodes,
    responses: responses.nodes,
  });

  return (
    <div {...props}>
      {isLiveData ? (
        <CiteDynamicTemplate
          allMongodbAiidprodTaxa={allMongodbAiidprodTaxa}
          incident_id={incidentData.incident_id}
          responses={responses}
          nlp_similar_incidents={nlp_similar_incidents}
          editor_similar_incidents={editor_similar_incidents}
          editor_dissimilar_incidents={editor_dissimilar_incidents}
          locationPathName={props.location.pathname}
          setIsLiveData={setIsLiveData}
          linkRecords={linkRecords}
        />
      ) : (
        <CiteTemplate
          incident={incidentData}
          sortedReports={sortedReports}
          variants={variants}
          incidentTitle={incidentTitle}
          entities={entities}
          timeline={timeline}
          locationPathName={props.location.pathname}
          allMongodbAiidprodTaxa={allMongodbAiidprodTaxa}
          allMongodbAiidprodClassifications={allMongodbAiidprodClassifications}
          nextIncident={nextIncident}
          prevIncident={prevIncident}
          nlp_similar_incidents={nlp_similar_incidents}
          editor_similar_incidents={editor_similar_incidents}
          editor_dissimilar_incidents={editor_dissimilar_incidents}
          setIsLiveData={setIsLiveData}
          linkRecords={linkRecords}
        />
      )}
    </div>
  );
}

export const Head = (props) => {
  const {
    location: { pathname: path },
    data: {
      allMongodbAiidprodReports,
      allMongodbTranslationsReports,
      incident,
      incidentTranslation,
    },
  } = props;

  const translation = incidentTranslation?.nodes.length > 0 ? incidentTranslation.nodes[0] : null;

  const { locale: language } = useLocalization();

  const { t } = useTranslation();

  const metaTitle = `${t('Incident {{id}}', { id: incident.incident_id })}: ${
    translation ? translation.title : incident.title
  }`;

  const metaDescription = translation ? translation.description : incident.description;

  const incidentReports = getTranslatedReports({
    allMongodbAiidprodReports,
    translations: { [language]: allMongodbTranslationsReports },
    language,
  });

  const sortedIncidentReports = sortIncidentsByDatePublished(incidentReports);

  const sortedReports = sortedIncidentReports.filter((report) => isCompleteReport(report));

  // The incident's own image, else its first report with one. SEE: server/incidentImage.ts
  const publicID = isRealPublicID(incident.cloudinary_id)
    ? incident.cloudinary_id
    : sortedReports.find((report) => isRealPublicID(report.cloudinary_id))?.cloudinary_id;

  const image = new CloudinaryImage(publicID, {
    cloudName: config.cloudinary.cloudName,
  });

  const metaImage = image.createCloudinaryURL();

  return (
    <HeadContent {...{ metaTitle, metaDescription, path, metaImage }} metaType="website">
      <IncidentStructuredData
        path={path}
        heading={metaTitle}
        title={translation ? translation.title : incident.title}
        description={metaDescription}
        date={incident.date}
        image={metaImage}
        editors={incident.editors}
      />
    </HeadContent>
  );
};

export const query = graphql`
  query CitationPageQuery(
    $incident_id: Int
    $report_numbers: [Int]
    $locale: String!
    $entity_ids: [String]
  ) {
    entityNames: allMongodbAiidprodEntities(filter: { entity_id: { in: $entity_ids } }) {
      nodes {
        entity_id
        name
      }
    }
    allMongodbAiidprodClassifications(
      filter: { incidents: { elemMatch: { incident_id: { eq: $incident_id } } } }
    ) {
      nodes {
        incidents {
          incident_id
        }
        id
        namespace
        notes
        attributes {
          short_name
          value_json
        }
        publish
      }
    }
    allMongodbAiidprodReports(filter: { report_number: { in: $report_numbers } }) {
      nodes {
        submitters
        date_published
        report_number
        title
        description
        url
        image_url
        cloudinary_id
        source_domain
        mongodb_id
        text
        authors
        epoch_date_submitted
        language
        tags
        inputs_outputs
        snippet_max_characters
      }
    }
    allMongodbTranslationsReports(
      filter: { report_number: { in: $report_numbers }, language: { eq: $locale } }
    ) {
      nodes {
        title
        text
        report_number
      }
    }
    incident: mongodbAiidprodIncidents(incident_id: { eq: $incident_id }) {
      incident_id
      image_url
      cloudinary_id
      reports {
        report_number
      }
      title
      description
      date
      editors {
        userId
        first_name
        last_name
      }
      flagged_dissimilar_incidents
      Alleged_developer_of_AI_system
      Alleged_deployer_of_AI_system
      Alleged_harmed_or_nearly_harmed_parties
      editor_notes
      implicated_systems
    }
    incidentTranslation: allMongodbTranslationsIncidents(
      filter: { incident_id: { eq: $incident_id }, language: { eq: $locale } }
    ) {
      nodes {
        title
        description
        incident_id
        language
      }
    }
  }
`;

export default CitePage;
