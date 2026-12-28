// CommonJS, so the build (gatsby-node.js and page creators) can use it as well as the site.

/*
 * @param classification - The document from the `classifications` collection.
 */
function getClassificationValue(classification, short_name) {
  const attribute =
    classification.attributes &&
    classification.attributes.find((attribute) => attribute.short_name == short_name);

  if (attribute) {
    return JSON.parse(attribute.value_json);
  }
}

module.exports = { getClassificationValue };
