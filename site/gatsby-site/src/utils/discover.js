const VIEW_TYPES = { INCIDENTS: 'incidents', REPORTS: 'reports' };

/**
 * Whether to show a Discover hit's incident title and description, or the report's own.
 *
 * The incidents view shows the incident's, but a report outside any incident has neither, and
 * the previous search's report hits stay on screen for a moment after switching to that view
 * (for example after "Clear filters"). Showing the report's own then keeps the page from
 * crashing on a missing text (Sentry AIID-5J).
 */
const showsIncident = (item, viewType) =>
  viewType === VIEW_TYPES.INCIDENTS && typeof item.incident_description === 'string';

const hitTitle = (item, viewType) =>
  (showsIncident(item, viewType) && item.incident_title) || item.title || '';

const hitText = (item, viewType) =>
  (showsIncident(item, viewType) ? item.incident_description : item.text) || '';

module.exports = { VIEW_TYPES, showsIncident, hitTitle, hitText };
