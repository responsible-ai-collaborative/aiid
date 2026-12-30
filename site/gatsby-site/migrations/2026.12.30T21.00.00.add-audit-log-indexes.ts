import { MongoClient } from 'mongodb';

/**
 * Creates the indexes the editor console's Change log and Translation status panels read by.
 * SEE: server/audit.ts, server/editorConsole/auditLog.ts, server/editorConsole/translations.ts
 *
 * `history.audit_log` gets an entry for every record the API changes, so it grows with every
 * edit. The panel lists it newest first, by editor, or for one record, and groups a request's
 * changes by `batch`. `translations.runs` is read for each kind's latest run.
 */

const AUDIT_INDEXES = [
  { key: { at: -1 }, name: 'audit_log_at_idx' },
  { key: { editor: 1, at: -1 }, name: 'audit_log_editor_at_idx' },
  { key: { collection: 1, id: 1, at: -1 }, name: 'audit_log_record_at_idx' },
  { key: { batch: 1 }, name: 'audit_log_batch_idx' },
] as const;

export const up = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const log = client.db('history').collection('audit_log');

  for (const { key, name } of AUDIT_INDEXES) {
    await log.createIndex(key, { name, background: true });
  }

  await client
    .db('translations')
    .collection('runs')
    .createIndex({ kind: 1, started_at: -1 }, { name: 'runs_kind_started_idx', background: true });
};

export const down = async ({ context: { client } }: { context: { client: MongoClient } }) => {
  const log = client.db('history').collection('audit_log');

  for (const { name } of AUDIT_INDEXES) {
    await log.dropIndex(name);
  }

  await client.db('translations').collection('runs').dropIndex('runs_kind_started_idx');
};
