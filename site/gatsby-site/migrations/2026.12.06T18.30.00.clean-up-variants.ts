import fs from 'fs';
import path from 'path';
import { Document, MongoClient } from 'mongodb';
import { linkReportsToIncidents } from '../server/fields/common';

/**
 * Removes the variants that do not belong to their incident, and links the ones that do.
 *
 * From #2801 (August 2024) `createVariant` called `linkReportsToIncidents` with its arguments
 * swapped, so no variant submitted since was linked to the incident it was submitted on. Each of
 * the 812 variants in the 2026-12-06 snapshot was reviewed against the incident it was submitted
 * on (worked out from the report each submission unlinked, see
 * `2026.12.06T18.00.00.restore-reports-unlinked-by-variants.ts`, and from its text):
 *
 * - `link` (27): describe the incident they were submitted on. They are linked to it.
 * - `remove` (778): 754 inputs from automated security scanners (August and November 2025), and
 *   24 that are spam, tests, pasted form text, unrelated complaints or a different incident.
 *   Each is unlinked from any incident and deleted. Only the snapshots keep a copy.
 * - `left_for_editors` (3) and `kept` (4, already linked): not touched.
 *
 * A listed report is changed only while it is still the variant that was reviewed: title, url and
 * source domain empty, and the same `created_at`. A variant is linked only while it is linked to
 * no incident and its incident exists. Idempotent. `down` unlinks the linked variants that are
 * still linked only to their incident; deleted variants can only be restored from a snapshot.
 */

export type VariantLink = { report_number: number; incident_id: number; created_at: string };

export type VariantRemoval = { report_number: number; created_at: string; reason: string };

export type VariantCleanup = {
  link: VariantLink[];
  remove: VariantRemoval[];
  left_for_editors: number[];
  kept: number[];
};

export const readCleanup = (): VariantCleanup =>
  JSON.parse(
    fs.readFileSync(path.join(__dirname, './data/variant_cleanup_2026_12_06.json'), 'utf8')
  );

/** Whether `doc` is still the variant that was reviewed */
export const isReviewedVariant = (doc: Document | null, created_at: string) =>
  !!doc &&
  doc.title === '' &&
  doc.url === '' &&
  doc.source_domain === '' &&
  doc.created_at instanceof Date &&
  doc.created_at.getTime() === new Date(created_at).getTime();

export const removeVariants = async (client: MongoClient, entries: VariantRemoval[]) => {
  const reports = client.db('aiidprod').collection('reports');

  let removed = 0;

  for (const { report_number, created_at } of entries) {
    const doc = await reports.findOne({ report_number });

    if (!doc) {
      continue;
    }

    if (!isReviewedVariant(doc, created_at)) {
      console.log(`report ${report_number}: not the variant that was reviewed, skipped`);

      continue;
    }

    // Unlinks it from any incident and recomputes that incident's embedding
    await linkReportsToIncidents(client, [report_number], []);

    await reports.deleteOne({ _id: doc._id });

    removed++;
  }

  return removed;
};

export const linkVariants = async (client: MongoClient, entries: VariantLink[]) => {
  const incidents = client.db('aiidprod').collection('incidents');

  const reports = client.db('aiidprod').collection('reports');

  let linked = 0;

  for (const { report_number, incident_id, created_at } of entries) {
    if (!isReviewedVariant(await reports.findOne({ report_number }), created_at)) {
      console.log(`report ${report_number}: not the variant that was reviewed, skipped`);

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

    console.log(`report ${report_number}: linked to incident ${incident_id}`);

    linked++;
  }

  return linked;
};

export const unlinkVariants = async (client: MongoClient, entries: VariantLink[]) => {
  const incidents = client.db('aiidprod').collection('incidents');

  for (const { report_number, incident_id } of entries) {
    const parents = await incidents
      .find({ reports: report_number }, { projection: { incident_id: 1 } })
      .toArray();

    if (parents.length === 1 && parents[0].incident_id === incident_id) {
      await linkReportsToIncidents(client, [report_number], []);
    }
  }
};

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const cleanup = readCleanup();

  const removed = await removeVariants(client, cleanup.remove);

  console.log(`Removed ${removed} of ${cleanup.remove.length} variants`);

  const linked = await linkVariants(client, cleanup.link);

  console.log(`Linked ${linked} of ${cleanup.link.length} variants to their incidents`);
};

export const down = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  await unlinkVariants(client, readCleanup().link);
};
