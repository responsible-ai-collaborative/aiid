// Category counts for the donut charts on /taxonomies, computed at build time so the page doesn't
// download every classification (about 8 MB) to count them in the browser.
// CommonJS, for gatsby-node.js (SEE: the taxonomyChartCounts resolver).

const { getClassificationValue } = require('./classificationValue');

const { isAiHarm } = require('./cset');

/**
 * Returns { [axis]: { [category]: count } } for each of `axes` that any counted classification
 * has, in the order given. Unpublished classifications, and CSETv1 classifications that aren't AI
 * harms, aren't counted. Axes with more than eight categories keep their nine largest and group
 * the rest under "All Others".
 */
const taxonomyChartCounts = ({ classifications, namespace, axes }) => {
  const categoryCounts = {};

  for (const classification of classifications) {
    if (classification.namespace != namespace || !classification.attributes) {
      continue;
    }

    if (getClassificationValue(classification, 'Publish') === false) {
      continue;
    }

    if (classification.namespace == 'CSETv1' && !isAiHarm(classification)) {
      continue;
    }

    for (const attribute of classification.attributes) {
      const axis = attribute.short_name;

      categoryCounts[axis] ||= {};

      const value = getClassificationValue(classification, axis);

      if (!value) continue;

      for (const category of Array.isArray(value) ? value : [value]) {
        categoryCounts[axis][category] ||= 0;
        categoryCounts[axis][category] += 1;
      }
    }
  }

  const result = {};

  for (const axis of axes) {
    const counts = categoryCounts[axis];

    if (!counts) continue;

    const categories = Object.keys(counts);

    const topCategories = categories
      .filter((category) => category)
      .sort((category1, category2) => counts[category2] - counts[category1])
      .slice(0, 9);

    if (categories.length > 8) {
      const bottomCategories = categories.filter((category) => !topCategories.includes(category));

      counts['All Others'] = 0;

      for (const category of bottomCategories) {
        counts['All Others'] += counts[category];
        delete counts[category];
      }
    }

    result[axis] = counts;
  }

  return result;
};

module.exports = { taxonomyChartCounts };
