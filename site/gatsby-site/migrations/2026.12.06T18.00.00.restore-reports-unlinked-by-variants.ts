import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';
import { linkReportsToIncidents } from '../server/fields/common';

/**
 * Puts back the reports that variant submissions unlinked from their incidents.
 *
 * From #2801 (August 2024) `createVariant` called `linkReportsToIncidents` with its arguments
 * swapped, so submitting a variant on incident N unlinked report number N from the incident that
 * held it (the new variant itself was never linked anywhere). The data file lists the 33 reports
 * this happened to, each with the incident it was taken from and the week it disappeared, worked
 * out from the weekly public snapshots: every one disappeared in a week variants were submitted,
 * still has `is_incident_report: true` (an editor's unlink sets it false), and was never linked
 * again.
 *
 * A listed report is linked back only while it exists, is linked to no incident, and its incident
 * exists. Linking recomputes the incident's embedding. Idempotent. `down` unlinks each listed
 * report that is still linked only to its listed incident, as the bug left it.
 */

export type RestoreEntry = {
  report_number: number;
  incident_id: number;
  /** The week of weekly snapshots in which the report left the incident */
  unlinked_between: [string, string];
};

export const readEntries = (): RestoreEntry[] =>
  JSON.parse(
    fs.readFileSync(path.join(__dirname, './data/restore_unlinked_reports_2026_12_06.json'), 'utf8')
  );

export const restoreReports = async (client: MongoClient, entries: RestoreEntry[]) => {
  const incidents = client.db('aiidprod').collection('incidents');

  const reports = client.db('aiidprod').collection('reports');

  const restored: RestoreEntry[] = [];

  for (const entry of entries) {
    const { report_number, incident_id } = entry;

    if (!(await reports.findOne({ report_number }, { projection: { _id: 1 } }))) {
      console.log(`report ${report_number}: not found, skipped`);

      continue;
    }

    const parents = await incidents
      .find({ reports: report_number }, { projection: { incident_id: 1 } })
      .toArray();

    if (parents.length > 0) {
      if (!parents.some((parent) => parent.incident_id === incident_id)) {
        console.log(
          `report ${report_number}: linked to ${parents
            .map((parent) => parent.incident_id)
            .join(', ')}, skipped`
        );
      }

      continue;
    }

    if (!(await incidents.findOne({ incident_id }, { projection: { _id: 1 } }))) {
      console.log(`report ${report_number}: incident ${incident_id} not found, skipped`);

      continue;
    }

    await linkReportsToIncidents(client, [report_number], [incident_id]);

    console.log(`report ${report_number}: linked back to incident ${incident_id}`);

    restored.push(entry);
  }

  return restored;
};

export const unlinkRestoredReports = async (client: MongoClient, entries: RestoreEntry[]) => {
  const incidents = client.db('aiidprod').collection('incidents');

  const reports = client.db('aiidprod').collection('reports');

  for (const { report_number, incident_id } of entries) {
    const parents = await incidents
      .find({ reports: report_number }, { projection: { incident_id: 1 } })
      .toArray();

    if (parents.length !== 1 || parents[0].incident_id !== incident_id) {
      continue;
    }

    await linkReportsToIncidents(client, [report_number], []);

    await reports.updateOne({ report_number }, { $set: { is_incident_report: true } });

    console.log(`report ${report_number}: unlinked from incident ${incident_id}`);
  }
};

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const entries = readEntries();

  const restored = await restoreReports(client, entries);

  console.log(`Linked back ${restored.length} of ${entries.length} reports`);
};

export const down = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  await unlinkRestoredReports(client, readEntries());
};
