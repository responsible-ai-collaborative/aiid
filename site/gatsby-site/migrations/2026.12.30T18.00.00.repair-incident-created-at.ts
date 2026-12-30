import { Document, MongoClient, ObjectId } from 'mongodb';

/**
 * Repairs the date each incident was created (`created_at`), shown on its citation page. SEE: #4049
 *
 * `2024.02.01T20.03.56.set-incidents-submissions-reports-created_at.js` set the `created_at` of
 * every incident then in the database to its incident date, at midnight UTC: the day of the event,
 * not the day the incident was opened. Incidents created since have the time they were inserted,
 * which is never exactly midnight to the millisecond.
 *
 * An incident whose `created_at` is exactly midnight UTC, or missing, gets the `date_modified` of
 * its first history entry, but only when two records agree that this entry is its creation: the
 * entry was saved within a day of the time in the incident's own `_id`. Incidents rewritten in
 * the April 2022 move to MongoDB have `_id`s from then, and those created before history was kept
 * have no entry from their creation, so neither agrees. The rest get no `created_at` rather than a
 * wrong one. Their history entries carry the same repaired value.
 *
 * Idempotent. `down` does nothing: the replaced values were each incident's `date` at midnight UTC.
 */

const DAY = 24 * 60 * 60 * 1000;

/** Whether `value` is a date at midnight UTC exactly, as the 2024 migration wrote them */
export const isMidnightUtc = (value: unknown) =>
  value instanceof Date && !isNaN(value.getTime()) && value.getTime() % DAY === 0;

const toDate = (value: unknown): Date | null => {
  if (value == null) return null;

  const date = value instanceof Date ? value : new Date(value as string);

  return isNaN(date.getTime()) ? null : date;
};

/**
 * The date an incident was created according to its first history entry, when its `_id` agrees,
 * or null.
 */
export const creationDate = (incident: Document, firstEntry: Document | null): Date | null => {
  const saved = toDate(firstEntry?.date_modified);

  if (!saved || !(incident._id instanceof ObjectId)) return null;

  const inserted = incident._id.getTimestamp();

  return Math.abs(saved.getTime() - inserted.getTime()) <= DAY ? saved : null;
};

export const repairIncidentCreatedAt = async (client: MongoClient) => {
  const incidents = client.db('aiidprod').collection('incidents');

  const history = client.db('history').collection('incidents');

  const counts = { checked: 0, repaired: 0, cleared: 0 };

  const cursor = incidents.find({}, { projection: { _id: 1, incident_id: 1, created_at: 1 } });

  for await (const incident of cursor) {
    if (incident.created_at != null && !isMidnightUtc(incident.created_at)) continue;

    counts.checked++;

    const [firstEntry] = await history
      .find({ incident_id: incident.incident_id })
      .sort({ _id: 1 })
      .limit(1)
      .toArray();

    const created_at = creationDate(incident, firstEntry ?? null);

    const update = created_at ? { $set: { created_at } } : { $unset: { created_at: '' } };

    if (created_at) {
      counts.repaired++;
    } else if (incident.created_at != null) {
      counts.cleared++;
    } else {
      continue;
    }

    await incidents.updateOne({ _id: incident._id }, update);

    await history.updateMany({ incident_id: incident.incident_id }, update);
  }

  return counts;
};

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const { checked, repaired, cleared } = await repairIncidentCreatedAt(client);

  console.log(
    `Incidents without a reliable created_at: ${checked}. Repaired from their history: ${repaired}. Cleared: ${cleared}.`
  );
};

export const down = async () => {};
