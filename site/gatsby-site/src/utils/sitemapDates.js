// Last-modified dates for the sitemap, so search engines recrawl the incident and report pages that
// changed instead of all of them. A page gets a date only when its records have one; others are
// listed without, which tells crawlers nothing rather than something wrong.

const latest = (dates, now) => {
  let result = null;

  for (const value of dates) {
    if (!value) continue;

    const date = new Date(value);

    // Skip unparseable dates, and future ones, which can only be bad data
    if (Number.isNaN(date.getTime()) || date > now) continue;

    if (!result || date > result) result = date;
  }

  return result;
};

const reportDates = (report) => [report?.date_modified, report?.date_submitted];

/**
 * Returns (path) => ISO date or undefined, for '/cite/<incident_id>/' and '/reports/<report_number>/'
 * in every language. An incident page shows its reports, so it changes when any of them does.
 */
const sitemapDates = ({ incidents = [], reports = [], languages, now = new Date() }) => {
  const byIncident = new Map();

  for (const incident of incidents) {
    const dates = [incident.date_modified, ...(incident.reports || []).flatMap(reportDates)];

    byIncident.set(String(incident.incident_id), latest(dates, now));
  }

  const byReport = new Map();

  for (const report of reports) {
    byReport.set(String(report.report_number), latest(reportDates(report), now));
  }

  const prefixes = languages.join('|');

  const pattern = new RegExp(`^(?:/(?:${prefixes}))?/(cite|reports)/(\\d+)/?$`);

  return (path) => {
    const match = pattern.exec(path);

    if (!match) return undefined;

    const [, kind, id] = match;

    const date = (kind === 'cite' ? byIncident : byReport).get(id);

    return date ? date.toISOString() : undefined;
  };
};

module.exports = { sitemapDates };
