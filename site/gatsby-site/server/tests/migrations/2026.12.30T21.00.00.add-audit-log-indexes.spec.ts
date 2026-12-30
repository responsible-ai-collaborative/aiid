import { expect, it } from '@jest/globals';
import { getClient } from '../utils';
import { down, up } from '../../../migrations/2026.12.30T21.00.00.add-audit-log-indexes';

describe('Migration: add audit log indexes', () => {

    const client = getClient();

    const names = async (database: string, collection: string) =>
        (await client.db(database).collection(collection).indexes()).map((index) => index.name).sort();

    it('creates the indexes on the audit log and translation runs, and down drops them', async () => {

        await client.db('history').collection('audit_log').insertOne({ at: new Date() });

        await client.db('translations').collection('runs').insertOne({ kind: 'reports', started_at: new Date() });

        await up({ context: { client } });

        expect(await names('history', 'audit_log')).toEqual([
            '_id_',
            'audit_log_at_idx',
            'audit_log_batch_idx',
            'audit_log_editor_at_idx',
            'audit_log_record_at_idx',
        ]);

        expect(await names('translations', 'runs')).toEqual(['_id_', 'runs_kind_started_idx']);

        await down({ context: { client } });

        expect(await names('history', 'audit_log')).toEqual(['_id_']);

        expect(await names('translations', 'runs')).toEqual(['_id_']);
    });
});
