import React, { useEffect, useRef, useState } from 'react';
import TextInputGroup from '../../components/forms/TextInputGroup';
import { StringParam, useQueryParam, withDefault } from 'use-query-params';
import useToastContext, { SEVERITY } from '../../hooks/useToast';
import { Button, Checkbox, Label as FlowbiteLabel, Spinner } from 'flowbite-react';
import {
  DELETE_ENTITY,
  FIND_ENTITIES,
  FIND_ENTITY,
  RENAME_ENTITY,
  UPDATE_ENTITY,
} from '../../graphql/entities';
import { getEntityId } from '../../utils/entities';
import AddEntityToIncidents from '../../components/entities/AddEntityToIncidents';
import { useMutation, useQuery } from '@apollo/client/react/hooks';
import { Form, Formik } from 'formik';
import { useTranslation, Trans } from 'react-i18next';
import { Link, navigate } from 'gatsby';
import useLocalizePath from 'components/i18n/useLocalizePath';
import DefaultSkeleton from 'elements/Skeletons/Default';
import * as Yup from 'yup';
import { format } from 'date-fns';
import { Typeahead } from 'react-bootstrap-typeahead';
import Label from '../../components/forms/Label';
import { FIND_ENTITY_RELATIONSHIPS } from '../../graphql/entity_relationships';
import { useUserContext } from 'contexts/UserContext';
import ApiLoginRequired from 'components/ui/ApiLoginRequired';
import useApiAccess from 'hooks/useApiAccess';

const schema = Yup.object().shape({
  name: Yup.string().required(),
});

function EditEntityPage(props) {
  const { hasApiAccess, loading: apiAccessLoading } = useApiAccess();

  const { t } = useTranslation();

  const { isRole, loading: loadingAuth } = useUserContext();

  const [entity, setEntity] = useState(null);

  const [entities, setEntities] = useState([]);

  const [entityId] = useQueryParam('entity_id', withDefault(StringParam, ''));

  const [entityRelationships, setEntityRelationships] = useState([]);

  const [updatedEntityRelationships, setUpdatedEntityRelationships] = useState([]);

  // Whether saving moves the entity to the address its name gives. Unset, it follows the name:
  // a new name moves it, and saving an entity whose name already differs from its address (from a
  // rename made before addresses could change) does not. SEE: #4067
  const [moveAddressChoice, setMoveAddressChoice] = useState(null);

  const newAddressFor = (name) => {
    const id = name?.trim() ? getEntityId(name.trim()) : '';

    return id && id !== entityId ? id : null;
  };

  const movesAddress = (name) =>
    !!newAddressFor(name) && (moveAddressChoice ?? name.trim() !== entity?.name);

  const { data: entitiesData, loading: loadingEntities } = useQuery(FIND_ENTITIES, {
    skip: !hasApiAccess,
  });

  const {
    data: entityData,
    loading: loadingEntity,
    refetch,
  } = useQuery(FIND_ENTITY, {
    skip: !hasApiAccess,
    variables: { filter: { entity_id: { EQ: entityId } } },
  });

  const loading = apiAccessLoading || loadingEntity;

  const [updateEntityMutation] = useMutation(UPDATE_ENTITY);

  const [renameEntityMutation] = useMutation(RENAME_ENTITY);

  const [deleteEntityMutation, { loading: deleting }] = useMutation(DELETE_ENTITY);

  const localizePath = useLocalizePath();

  // Deleting is for a tag that should not exist at all; merging (on /entities/merge)
  // is for a duplicate of another entity. Every reference — incidents, submissions,
  // relationships, subscriptions — is removed with it. SEE: #4036
  const handleDelete = async () => {
    if (
      !confirm(
        t(
          'Delete the entity "{{name}}"? It will be removed from every incident, submission, relationship and subscription that refers to it. This cannot be undone.',
          { name: entity?.name }
        )
      )
    ) {
      return;
    }

    try {
      const { data } = await deleteEntityMutation({ variables: { entityId } });

      const summary = data.deleteEntity;

      addToast({
        message: t(
          'Entity deleted. Removed from {{incidents}} incident(s), {{submissions}} submission(s), {{relationships}} relationship(s) and {{subscriptions}} subscription(s).',
          {
            incidents: summary.incidents_updated,
            submissions: summary.submissions_updated,
            relationships: summary.relationships_deleted,
            subscriptions: summary.subscriptions_deleted,
          }
        ),
        severity: SEVERITY.success,
      });

      navigate(localizePath({ path: '/entities/' }));
    } catch (error) {
      addToast({
        message: t('Error deleting Entity.'),
        severity: SEVERITY.danger,
        error,
      });
    }
  };

  const {
    data: entityRelationshipsData,
    refetch: refetchEntityRelationships,
    loading: loadingEntityRelationships,
  } = useQuery(FIND_ENTITY_RELATIONSHIPS, {
    skip: !hasApiAccess,
    variables: {
      filter: {
        OR: [{ sub: { EQ: entityId } }, { obj: { EQ: entityId }, is_symmetric: { EQ: true } }],
      },
    },
  });

  useEffect(() => {
    if (!loadingEntities && entitiesData?.entities) {
      let entitiesOptions = entitiesData.entities.map((entity) => {
        return {
          id: entity.entity_id,
          label: entity.name,
        };
      });

      let options = [];

      if (!loadingEntityRelationships && entityRelationshipsData?.entity_relationships) {
        options = entityRelationshipsData.entity_relationships.map((entityRelationship) => {
          if (entityRelationship.sub.entity_id === entityId) {
            return {
              id: entityRelationship.obj.entity_id,
              label: entitiesData.entities.find(
                (entity) => entity.entity_id === entityRelationship.obj.entity_id
              ).name,
            };
          } else {
            return {
              id: entityRelationship.sub.entity_id,
              label: entitiesData.entities.find(
                (entity) => entity.entity_id === entityRelationship.sub.entity_id
              ).name,
            };
          }
        });
      }
      setEntityRelationships(options);
      setUpdatedEntityRelationships(options);

      entitiesOptions = entitiesOptions.filter((entity) => entity.id !== entityId);
      setEntities(entitiesOptions);
    }
  }, [loadingEntities, entitiesData, entityRelationshipsData, loadingEntityRelationships]);

  const addToast = useToastContext();

  const movedToast = useRef(null);

  useEffect(() => {
    if (movedToast.current) {
      addToast(movedToast.current);

      movedToast.current = null;
    }
  }, [entityId]);

  useEffect(() => {
    if (entityData?.entity) {
      setEntity({
        ...entityData.entity,
      });
    }
  }, [entityData]);

  const handleSubmit = async (values) => {
    try {
      // Process the updated relationships and perform necessary updates in the database
      const relationshipsToAdd = updatedEntityRelationships.filter(
        (rel) => !entityRelationships.some((er) => er.id === rel.id)
      );

      const relationshipsToRemove = entityRelationships.filter(
        (er) => !updatedEntityRelationships.some((rel) => rel.id === er.id)
      );

      const name = values.name.trim();

      let targetId = entityId;

      // Moving to a new address goes first, and the rest is saved at the new address.
      if (movesAddress(values.name)) {
        const { data } = await renameEntityMutation({ variables: { entityId, name } });

        targetId = data.renameEntity.entity_id;
      }

      await updateEntityMutation({
        variables: {
          input: {
            entity_id: targetId,
            created_at: values.created_at,
            name,
            date_modified: new Date().toISOString(),
            entity_relationships_to_add: relationshipsToAdd,
            entity_relationships_to_remove: relationshipsToRemove,
          },
        },
      });

      if (targetId !== entityId) {
        // Shown once the page is at the new address: changing pages clears the messages.
        movedToast.current = {
          message: t(
            'Entity renamed. Its address is now /entities/{{id}}, and the old address will link there after the next build.',
            { ns: 'entities', id: targetId }
          ),
          severity: SEVERITY.success,
        };

        setMoveAddressChoice(null);

        navigate(localizePath({ path: `/entities/edit?entity_id=${targetId}` }), { replace: true });

        return;
      }

      refetch();
      refetchEntityRelationships();

      addToast({
        message: t('Entity updated successfully.'),
        severity: SEVERITY.success,
      });
    } catch (error) {
      addToast({
        message: t('Error updating Entity.'),
        severity: SEVERITY.danger,
        error,
      });
    }
  };

  if (loadingAuth || apiAccessLoading) {
    return <DefaultSkeleton />;
  }

  // Every read on this page goes through the API, which requires a login
  // (SEE: server/apiAccess.ts). Checked before the role test below so a
  // logged-out visitor is told to log in rather than that they lack a role
  // they could not yet hold.
  if (!hasApiAccess) {
    return <ApiLoginRequired />;
  }

  // Matches /entities/merge — editing an entity is an editorial action.
  if (!isRole('incident_editor')) {
    return <div>Not enough permissions</div>;
  }

  return (
    <div className={'w-full'} {...props}>
      {!loading && entity && (
        <div className="flex flex-row justify-between flex-wrap">
          <h1 className="mb-5">
            <Trans ns="entities">Editing Entity</Trans>
          </h1>
          <Link to={`/entities/${entityId}`} className="hover:no-underline mb-5">
            <Button outline={true} color={'light'}>
              <Trans ns="entities">Back to Entity: {{ name: entity.name }}</Trans>
            </Button>
          </Link>
        </div>
      )}

      {loading && <DefaultSkeleton />}
      {entity === null && !loading && <div>Entity not found</div>}

      {entity && (
        <>
          <Formik
            validationSchema={schema}
            onSubmit={handleSubmit}
            initialValues={{
              ...entity,
            }}
            enableReinitialize
          >
            {({
              values,
              isValid,
              isSubmitting,
              submitForm,
              errors,
              touched,
              handleChange,
              handleBlur,
            }) => (
              <>
                <Form>
                  <div className="mb-3 flex flex-col gap-2">
                    <TextInputGroup
                      label={`*${t('Name')}`}
                      type="text"
                      placeholder={t('Name')}
                      name="name"
                      value={values.name}
                      handleChange={handleChange}
                      values={values}
                      errors={errors}
                      touched={touched}
                      handleBlur={handleBlur}
                    />

                    {newAddressFor(values.name) && (
                      <div className="flex items-start gap-2 text-sm -mt-1">
                        <Checkbox
                          id="move-address"
                          data-cy="entity-move-address"
                          className="mt-0.5"
                          checked={movesAddress(values.name)}
                          onChange={(e) => setMoveAddressChoice(e.target.checked)}
                        />
                        <FlowbiteLabel htmlFor="move-address" className="font-normal">
                          {t('Move it to /entities/{{id}}', {
                            ns: 'entities',
                            id: newAddressFor(values.name),
                          })}
                          <span className="block text-gray-600">
                            {t(
                              'Its incidents, relationships and followers move with it, and the old address will link to the new one after the next build.',
                              { ns: 'entities' }
                            )}
                          </span>
                        </FlowbiteLabel>
                      </div>
                    )}

                    <TextInputGroup
                      name="created_at"
                      label={t('Creation Date')}
                      type="text"
                      value={
                        values.created_at
                          ? format(new Date(values.created_at), 'yyyy-MM-dd')
                          : undefined
                      }
                      disabled={true}
                    />

                    <TextInputGroup
                      name="date_modified"
                      label={t('Last modified')}
                      type="text"
                      value={
                        values.date_modified
                          ? format(new Date(values.date_modified), 'yyyy-MM-dd hh:mm a')
                          : undefined
                      }
                      disabled={true}
                    />

                    <Label
                      label={t('Entity Relationships', { ns: 'entities' })}
                      popover="entityRelationships"
                    />
                    <Typeahead
                      id="ta-entity-relationships"
                      inputProps={{ 'data-cy': 'entity-relationships' }}
                      className={`Typeahead`}
                      onKeyDown={(e) => {
                        if (e.key === ',') {
                          e.preventDefault();
                        }
                      }}
                      multiple
                      onChange={(selected) => setUpdatedEntityRelationships(selected)}
                      options={entities}
                      selected={updatedEntityRelationships}
                      placeholder={
                        loadingEntityRelationships
                          ? t('Loading related entities...', { ns: 'entities' })
                          : t('Add or remove relationships to other entities', { ns: 'entities' })
                      }
                      loading={loadingEntityRelationships}
                    />
                  </div>
                </Form>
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
                        <Trans>Updating...</Trans>
                      </div>
                    </>
                  ) : (
                    <Trans>Save</Trans>
                  )}
                </Button>
                <AddEntityToIncidents entityId={entityId} name={entity.name} />
                <div className="mt-8 pt-4 border-t border-gray-200">
                  <Button
                    color="failure"
                    onClick={handleDelete}
                    disabled={isSubmitting || deleting}
                    className="flex disabled:opacity-50"
                    data-cy="delete-entity-btn"
                  >
                    {deleting ? (
                      <>
                        <Spinner size="sm" />
                        <div className="ml-2">
                          <Trans>Deleting...</Trans>
                        </div>
                      </>
                    ) : (
                      <Trans>Delete entity</Trans>
                    )}
                  </Button>
                </div>
              </>
            )}
          </Formik>
        </>
      )}
    </div>
  );
}

export default EditEntityPage;
