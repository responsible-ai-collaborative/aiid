import React, { useState } from 'react';
import { useLazyQuery, useMutation } from '@apollo/client/react/hooks';
import { Button, Label, Select, Spinner, Textarea } from 'flowbite-react';
import { Trans, useTranslation } from 'react-i18next';
import { ADD_ENTITY_TO_INCIDENTS, ADD_ENTITY_TO_INCIDENTS_PREVIEW } from '../../graphql/entities';
import { parseIncidentIds } from '../../utils/incidentIds';
import useToastContext, { SEVERITY } from '../../hooks/useToast';
import Link from '../ui/Link';

/** The four entity fields, by the names the mutation and the incident query use for them. */
const FIELDS = [
  {
    value: 'deployer',
    property: 'AllegedDeployerOfAISystem',
    label: 'Alleged Deployer of AI System',
  },
  {
    value: 'developer',
    property: 'AllegedDeveloperOfAISystem',
    label: 'Alleged Developer of AI System',
  },
  {
    value: 'harmed',
    property: 'AllegedHarmedOrNearlyHarmedParties',
    label: 'Alleged Harmed or Nearly Harmed Parties',
  },
  { value: 'implicated_system', property: 'implicated_systems', label: 'Implicated Systems' },
];

const IncidentLinks = ({ ids }) =>
  ids.map((id, index) => (
    <React.Fragment key={id}>
      {index > 0 && ', '}
      <Link to={`/cite/${id}/`}>#{id}</Link>
    </React.Fragment>
  ));

/**
 * Adds an entity to one entity field of many incidents at once, for retrospective tagging. The
 * editor reviews which incidents will change before anything is saved. SEE: addEntityToIncidents
 * in server/fields/entities.ts, #4093
 */
export default function AddEntityToIncidents({ entityId, name }) {
  const { t } = useTranslation(['entities', 'translation']);

  const addToast = useToastContext();

  const [field, setField] = useState('deployer');

  const [text, setText] = useState('');

  const [preview, setPreview] = useState(null);

  const [result, setResult] = useState(null);

  const [findIncidents, { loading: loadingPreview }] = useLazyQuery(
    ADD_ENTITY_TO_INCIDENTS_PREVIEW,
    {
      fetchPolicy: 'network-only',
    }
  );

  const [addEntityToIncidents, { loading: saving }] = useMutation(ADD_ENTITY_TO_INCIDENTS);

  const { ids, invalid } = parseIncidentIds(text);

  const selected = FIELDS.find((f) => f.value === field);

  const review = async () => {
    setResult(null);

    try {
      const { data, error } = await findIncidents({
        variables: { filter: { incident_id: { IN: ids } } },
      });

      if (error) throw error;

      const byId = new Map(data.incidents.map((incident) => [incident.incident_id, incident]));

      const toAdd = [];

      const already = [];

      const missing = [];

      for (const id of ids) {
        const incident = byId.get(id);

        if (!incident) {
          missing.push(id);
        } else if ((incident[selected.property] || []).some((e) => e.entity_id === entityId)) {
          already.push(id);
        } else {
          toAdd.push(incident);
        }
      }

      setPreview({ toAdd, already, missing });
    } catch (error) {
      addToast({
        message: t('Error loading the incidents.'),
        severity: SEVERITY.danger,
        error,
      });
    }
  };

  const save = async () => {
    try {
      const { data } = await addEntityToIncidents({
        variables: { entityId, field, incidentIds: preview.toAdd.map((i) => i.incident_id) },
      });

      setResult(data.addEntityToIncidents);

      setPreview(null);

      setText('');

      addToast({
        message: t('Added to {{count}} incidents.', {
          count: data.addEntityToIncidents.added.length,
        }),
        severity: SEVERITY.success,
      });
    } catch (error) {
      addToast({
        message: t('Error adding the entity to incidents.'),
        severity: SEVERITY.danger,
        error,
      });
    }
  };

  return (
    <div className="mt-8 pt-4 border-t border-gray-200" data-cy="add-to-incidents">
      <h2 className="text-lg font-semibold mb-1">
        <Trans ns="entities">Add to incidents</Trans>
      </h2>
      <p className="text-sm text-gray-600 mb-3">
        <Trans ns="entities">
          Add this entity to many incidents at once. Each incident is saved with its history, as on
          its edit page. Incidents that already list it are left as they are.
        </Trans>
      </p>
      <div className="flex flex-col gap-3 max-w-2xl">
        <div>
          <Label htmlFor="add-to-incidents-field" value={t('Field')} />
          <Select
            id="add-to-incidents-field"
            data-cy="add-to-incidents-field"
            value={field}
            onChange={(e) => {
              setField(e.target.value);
              setPreview(null);
            }}
          >
            {FIELDS.map(({ value, label }) => (
              <option key={value} value={value}>
                {t(label, { ns: 'translation' })}
              </option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="add-to-incidents-ids" value={t('Incident numbers')} />
          <Textarea
            id="add-to-incidents-ids"
            data-cy="add-to-incidents-ids"
            rows={3}
            value={text}
            placeholder="12, 45, 101-105"
            onChange={(e) => {
              setText(e.target.value);
              setPreview(null);
            }}
          />
          {invalid.length > 0 && (
            <p className="text-sm text-red-700 mt-1" data-cy="add-to-incidents-invalid">
              {t('Not incident numbers: {{parts}}', { parts: invalid.join(', ') })}
            </p>
          )}
        </div>
        {!preview && (
          <div>
            <Button
              color="light"
              data-cy="add-to-incidents-review"
              disabled={
                ids.length === 0 || ids.length > 1000 || invalid.length > 0 || loadingPreview
              }
              onClick={review}
            >
              {loadingPreview && <Spinner size="sm" className="mr-2" />}
              <Trans ns="entities">Review changes</Trans>
            </Button>
          </div>
        )}
        {preview && (
          <div className="flex flex-col gap-2 text-sm" data-cy="add-to-incidents-preview">
            {preview.toAdd.length > 0 ? (
              <>
                <p>
                  {t('“{{name}}” will be added as {{field}} to:', {
                    name,
                    field: t(selected.label, { ns: 'translation' }),
                  })}
                </p>
                <ul className="list-disc pl-5 max-h-64 overflow-y-auto">
                  {preview.toAdd.map(({ incident_id, title }) => (
                    <li key={incident_id}>
                      <Link to={`/cite/${incident_id}/`}>#{incident_id}</Link> {title}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{t('No incidents to change.')}</p>
            )}
            {preview.already.length > 0 && (
              <p>
                {t('Already listed it:')} <IncidentLinks ids={preview.already} />
              </p>
            )}
            {preview.missing.length > 0 && (
              <p className="text-red-700">
                {t('Not found: {{ids}}', {
                  ids: preview.missing.map((id) => `#${id}`).join(', '),
                })}
              </p>
            )}
            <div className="flex gap-2">
              <Button
                data-cy="add-to-incidents-button"
                disabled={preview.toAdd.length === 0 || saving}
                onClick={save}
              >
                {saving && <Spinner size="sm" className="mr-2" />}
                {t('Add to {{count}} incidents', { count: preview.toAdd.length })}
              </Button>
              <Button color="light" disabled={saving} onClick={() => setPreview(null)}>
                <Trans>Cancel</Trans>
              </Button>
            </div>
          </div>
        )}
        {result?.added.length > 0 && (
          <p className="text-sm" data-cy="add-to-incidents-result">
            {t('Added to:')} <IncidentLinks ids={result.added} />
          </p>
        )}
      </div>
    </div>
  );
}
