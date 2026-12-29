// CommonJS, so the build (gatsby-node.js and page creators) can use it as well as the site.

/*
 * @param classification - The document from the `classifications` collection.
 * @returns The attribute's value, null if it is stored without one, or undefined if the
 * classification lacks the attribute.
 */
function getClassificationValue(classification, short_name) {
  const attribute =
    classification.attributes &&
    classification.attributes.find((attribute) => attribute.short_name == short_name);

  if (attribute) {
    // Some stored attributes have no value_json. A GraphQL query gives null for them, but
    // documents read as stored (as the taxonomyChartCounts resolver does) leave it undefined.
    return attribute.value_json == null ? null : JSON.parse(attribute.value_json);
  }
}

module.exports = { getClassificationValue };
