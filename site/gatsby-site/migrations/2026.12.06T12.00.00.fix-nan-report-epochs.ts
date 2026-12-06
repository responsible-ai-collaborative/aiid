import { Collection, Document, MongoClient } from 'mongodb';

/**
 * Repairs reports stored with NaN in an `epoch_date_*` field.
 *
 * `createVariant` accepted any `date_published` string and stored `Math.floor(new Date(value)
 * .getTime() / 1000)`, which is NaN for anything that is not a date. GraphQL cannot serialize
 * NaN as an Int ("Int cannot represent non-integer value: NaN", Sentry AIID-33), and Apollo
 * Client drops the whole result of a query with an error, so one such report empties every list
 * that includes it: the variants table (`/apps/variants`) stopped loading. The mutation now
 * refuses dates it cannot read; this migration fixes the reports already stored.
 *
 * Each NaN epoch is recomputed from its date field (`epoch_date_published` from
 * `date_published`, and so on). When that date is missing or invalid too, the first valid date of
 * the fallbacks below is used for both the date and the epoch. History snapshots get the same
 * repair. Idempotent; `down` does nothing, since the NaN values carry no information.
 */

/** The date each epoch field is derived from, then the dates to fall back on, in order */
export const EPOCH_SOURCES: Record<string, string[]> = {
  epoch_date_published: ['date_published', 'date_submitted', 'created_at', 'date_modified'],
  epoch_date_submitted: ['date_submitted', 'created_at', 'date_modified', 'date_published'],
  epoch_date_modified: ['date_modified', 'date_submitted', 'created_at', 'date_published'],
};

const toValidDate = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value as string | number);

  return Number.isFinite(date.getTime()) ? date : null;
};

/**
 * The `$set` that repairs one document's NaN epochs, or null when it has none to repair (or no
 * valid date to repair them from).
 */
export const epochRepair = (doc: Document, fields: string[]): Record<string, unknown> | null => {
  const set: Record<string, unknown> = {};

  for (const field of fields) {
    if (typeof doc[field] !== 'number' || !Number.isNaN(doc[field])) {
      continue;
    }

    const [dateField, ...fallbacks] = EPOCH_SOURCES[field];

    const date = toValidDate(doc[dateField]);

    if (date) {
      set[field] = Math.floor(date.getTime() / 1000);

      continue;
    }

    const fallback = fallbacks.map((name) => toValidDate(doc[name])).find(Boolean);

    if (fallback) {
      set[dateField] = fallback;

      set[field] = Math.floor(fallback.getTime() / 1000);
    }
  }

  return Object.keys(set).length ? set : null;
};

export const repairEpochs = async (
  collection: Collection<Document>,
  fields: string[]
): Promise<{ found: number; repaired: number }> => {
  // MongoDB matches NaN with NaN in a query
  const docs = await collection.find({ $or: fields.map((field) => ({ [field]: NaN })) }).toArray();

  let repaired = 0;

  for (const doc of docs) {
    const set = epochRepair(doc, fields);

    if (!set) {
      console.log(`${collection.collectionName} ${doc._id}: no valid date to repair from`);

      continue;
    }

    await collection.updateOne({ _id: doc._id }, { $set: set });

    console.log(
      `${collection.collectionName} ${doc._id} (report ${doc.report_number}): ${JSON.stringify(
        set
      )}`
    );

    repaired++;
  }

  return { found: docs.length, repaired };
};

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const reports = await repairEpochs(client.db('aiidprod').collection('reports'), [
    'epoch_date_published',
    'epoch_date_submitted',
  ]);

  console.log(`aiidprod.reports: repaired ${reports.repaired} of ${reports.found} with NaN epochs`);

  const history = await repairEpochs(client.db('history').collection('reports'), [
    'epoch_date_published',
    'epoch_date_submitted',
    'epoch_date_modified',
  ]);

  console.log(`history.reports: repaired ${history.repaired} of ${history.found} with NaN epochs`);
};

export const down = async () => {};
