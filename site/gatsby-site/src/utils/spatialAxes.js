// The classification fields the spatial view (/summaries/spatial) can colour incidents by. The page
// creator sends only these fields' attributes, so the page doesn't download free-text answers it
// can never show (about 7 MB); the page lists the same axes in its menu.
// CommonJS, for page-creators/createTsneVisualizationPage.js.

const DEFAULT_SPATIAL_AXIS = 'CSETv1::Sector of Deployment';

const attributeIsNotEmpty = (attribute) =>
  attribute && ![null, undefined, '""', 'null', '', '[]'].includes(attribute.value_json);

/**
 * Axes ('namespace::field') with more than one value that some incidents share, leaving out fields
 * the taxonomy hides from search and CSET fields not in `csetClassifications`.
 */
const spatialAxes = ({ classifications, taxa, csetClassifications }) => {
  const attributesByAxis = {};

  for (const classification of classifications) {
    if (classification.attributes == null || classification.attributes.length == 0) continue;

    const taxonomy = taxa.find((taxonomy) => taxonomy.namespace == classification.namespace);

    for (const attribute of classification.attributes) {
      if (!attributeIsNotEmpty(attribute)) continue;

      const axis = classification.namespace + '::' + attribute.short_name;

      const field = taxonomy.field_list.find((field) => field.short_name == attribute.short_name);

      if (!field?.hide_search) {
        attributesByAxis[axis] ||= [];
        attributesByAxis[axis].push(attribute);
      }
    }
  }

  return Object.keys(attributesByAxis).filter((axis) => {
    const axisAttributes = attributesByAxis[axis];

    const uniqueValues = new Set(axisAttributes.map((a) => a.value_json));

    const multipleValuesExist = 1 < uniqueValues.size;

    const repeatingValuesExist = uniqueValues.size < axisAttributes.length;

    return (
      multipleValuesExist &&
      repeatingValuesExist &&
      (axis.split('::')[0] != 'CSET' || csetClassifications.includes(axis.split('::')[1]))
    );
  });
};

/**
 * The classifications with only the attributes of the axes the view can show (and its default
 * axis). Every classification stays, so each incident's points find the same classification.
 */
const spatialClassifications = ({ classifications, taxa, csetClassifications }) => {
  const axes = new Set([
    ...spatialAxes({ classifications, taxa, csetClassifications }),
    DEFAULT_SPATIAL_AXIS,
  ]);

  return classifications.map(({ incidents, namespace, attributes }) => ({
    incidents,
    namespace,
    attributes: (attributes || []).filter((attribute) =>
      axes.has(namespace + '::' + attribute.short_name)
    ),
  }));
};

/**
 * A compact form of the classifications for the page: each field name is listed once per
 * namespace, and each classification is [namespace, incident ids, field index, value_json, ...].
 * Without the repeated key and field names, the data is about a third of the size.
 */
const packSpatialClassifications = (classifications) => {
  const fields = {};

  const rows = classifications.map(({ namespace, incidents, attributes }) => {
    fields[namespace] ||= [];

    const names = fields[namespace];

    const values = [];

    for (const { short_name, value_json } of attributes) {
      let index = names.indexOf(short_name);

      if (index < 0) index = names.push(short_name) - 1;

      values.push(index, value_json);
    }

    return [namespace, incidents.map(({ incident_id }) => incident_id), ...values];
  });

  return { fields, rows };
};

/** The classifications in the shape the page uses: { namespace, incidents, attributes }. */
const unpackSpatialClassifications = ({ fields, rows }) =>
  rows.map(([namespace, incidentIds, ...values]) => {
    const attributes = [];

    for (let i = 0; i < values.length; i += 2) {
      attributes.push({ short_name: fields[namespace][values[i]], value_json: values[i + 1] });
    }

    return {
      incidents: incidentIds.map((incident_id) => ({ incident_id })),
      namespace,
      attributes,
    };
  });

module.exports = {
  DEFAULT_SPATIAL_AXIS,
  attributeIsNotEmpty,
  spatialAxes,
  spatialClassifications,
  packSpatialClassifications,
  unpackSpatialClassifications,
};
