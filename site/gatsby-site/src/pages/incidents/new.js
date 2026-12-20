import React, { useEffect, useState } from 'react';
import IncidentForm, { schema } from '../../components/incidents/IncidentForm';
import useToastContext, { SEVERITY } from '../../hooks/useToast';
import { NumberParam, useQueryParam, withDefault } from 'use-query-params';
import { Button, Spinner } from 'flowbite-react';
import { FIND_INCIDENT, GET_LATEST_INCIDENT_ID, INSERT_INCIDENT } from '../../graphql/incidents';
import { FIND_ENTITIES, UPSERT_ENTITY } from '../../graphql/entities';
import { useMutation, useQuery } from '@apollo/client/react/hooks';
import { Formik } from 'formik';
import { LocalizedLink, useLocalization } from 'plugins/gatsby-theme-i18n';
import { useTranslation, Trans } from 'react-i18next';
import { processEntities } from '../../utils/entities';
import DefaultSkeleton from 'elements/Skeletons/Default';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';

function NewIncidentPage() {
  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  const [incidentIdToClone] = useQueryParam('incident_id', withDefault(NumberParam, 0));

  const { t, i18n } = useTranslation();

  const { data: incidentToCloneData, loading: loadingIncidentToClone } = useQuery(FIND_INCIDENT, {
    skip: !hasApiAccess,
    variables: { filter: { incident_id: { EQ: incidentIdToClone } } },
  });

  const [initialValues, setInitialValues] = useState(null);

  const { data: entitiesData, loading: loadingEntities } = useQuery(FIND_ENTITIES, {
    skip: !hasApiAccess,
  });

  const { data: lastIncident, loading: loadingLastIncident } = useQuery(GET_LATEST_INCIDENT_ID, {
    skip: !hasApiAccess,
  });

  // `apiAccessLoading` covers the moment before the session resolves, while the
  // queries above are still skipped.
  const loading =
    apiAccessLoading || loadingLastIncident || loadingEntities || loadingIncidentToClone;

  const [insertIncident] = useMutation(INSERT_INCIDENT);

  const [createEntityMutation] = useMutation(UPSERT_ENTITY);

  const addToast = useToastContext();

  const { locale } = useLocalization();

  const insertSuccessToast = ({ newIncidentId, reportCount = 0 }) => ({
    message: (
      <>
        <Trans i18n={i18n} newIncidentId={newIncidentId}>
          You have successfully create Incident {{ newIncidentId }}.{' '}
          <LocalizedLink language={locale} to={'/cite/' + newIncidentId}>
            View incident
          </LocalizedLink>
          .
        </Trans>
        {reportCount > 0 && (
          <>
            {' '}
            <Trans i18n={i18n} count={reportCount}>
              {{ count: reportCount }} existing report(s) linked.
            </Trans>
          </>
        )}
      </>
    ),
    severity: SEVERITY.success,
  });

  const updateErrorToast = ({ newIncidentId, error }) => ({
    message: t('Error creating incident {{incidentId}}.', { incidentId: newIncidentId }),
    severity: SEVERITY.danger,
    error,
  });

  const handleSubmit = async (values) => {
    const newIncidentId = lastIncident.incidents[0].incident_id + 1;

    try {
      const newIncident = {
        ...values,
        incident_id: newIncidentId,
        // Existing reports chosen in the form become this incident's reports too;
        // they stay linked to the incidents they already belong to. SEE: #4052
        reports: { link: values.reports || [] },
        editors: { link: values.editors },
        embedding: {
          ...values.embedding,
        },
        date_modified: new Date(),
      };

      const { entities } = entitiesData;

      newIncident.AllegedDeveloperOfAISystem = await processEntities(
        entities,
        values.AllegedDeveloperOfAISystem,
        createEntityMutation
      );

      newIncident.AllegedDeployerOfAISystem = await processEntities(
        entities,
        values.AllegedDeployerOfAISystem,
        createEntityMutation
      );

      newIncident.AllegedHarmedOrNearlyHarmedParties = await processEntities(
        entities,
        values.AllegedHarmedOrNearlyHarmedParties,
        createEntityMutation
      );

      newIncident.implicated_systems = await processEntities(
        entities,
        values.implicated_systems,
        createEntityMutation
      );

      newIncident.editor_similar_incidents = [];
      newIncident.editor_dissimilar_incidents = [];
      newIncident.flagged_dissimilar_incidents = [];

      await insertIncident({ variables: { data: newIncident } });

      addToast(insertSuccessToast({ newIncidentId, reportCount: (values.reports || []).length }));
    } catch (error) {
      addToast(updateErrorToast({ newIncidentId, error }));
    }
  };

  useEffect(() => {
    if (incidentToCloneData) {
      if (incidentToCloneData.incident) {
        const {
          title,
          description,
          date,
          AllegedDeployerOfAISystem,
          AllegedDeveloperOfAISystem,
          AllegedHarmedOrNearlyHarmedParties,
          implicated_systems,
          editors,
          editor_notes,
        } = incidentToCloneData.incident;

        setInitialValues({
          title,
          description,
          date,
          AllegedDeployerOfAISystem: AllegedDeployerOfAISystem.map((entity) => entity.entity_id),
          AllegedDeveloperOfAISystem: AllegedDeveloperOfAISystem.map((entity) => entity.entity_id),
          AllegedHarmedOrNearlyHarmedParties: AllegedHarmedOrNearlyHarmedParties.map(
            (entity) => entity.entity_id
          ),
          implicated_systems: implicated_systems.map((entity) => entity.entity_id),
          editor_notes: editor_notes ?? '',
          editors: editors.map((editor) => editor.userId),
          reports: [],
        });
      } else {
        setInitialValues({ editors: [], editor_notes: '', reports: [] });
      }
    }
  }, [incidentToCloneData]);

  const entityNames = entitiesData?.entities
    ? entitiesData.entities.map((node) => node.name).sort()
    : [];

  // Every read on this page goes through the API, which requires a login
  // (SEE: server/apiAccess.ts), so a logged-out visitor is given the reason
  // instead of an empty page.
  if (!apiAccessLoading && !hasApiAccess) {
    return <ApiLoginRequired />;
  }
  return (
    <div className={'w-full'}>
      {!loading && (
        <div className="flex flex-row justify-between flex-wrap">
          <h1 className="mb-5">
            <Trans>New Incident</Trans>
          </h1>
        </div>
      )}

      {loading && <DefaultSkeleton />}

      {!loading && initialValues && (
        <Formik validationSchema={schema} onSubmit={handleSubmit} initialValues={initialValues}>
          {({ isValid, isSubmitting, submitForm }) => (
            <>
              <IncidentForm entityNames={entityNames} isNewIncident={true} />
              <Button
                onClick={submitForm}
                type="submit"
                disabled={!isValid || isSubmitting}
                className="mt-3 flex disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <Spinner size="sm" />
                    <div className="ml-2">
                      <Trans>Saving...</Trans>
                    </div>
                  </>
                ) : (
                  <Trans>Save</Trans>
                )}
              </Button>
            </>
          )}
        </Formik>
      )}
    </div>
  );
}

export default NewIncidentPage;
