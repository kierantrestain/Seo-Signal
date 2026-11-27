import { describe, expect, it } from 'vitest';
import pg from 'pg';
import { MIGRATIONS, migratePostgres, runMigrations } from './index.js';

const url = process.env.SIGNAL_TEST_PG_MIGRATION_URL;

describe.runIf(url)('migrations on real PostgreSQL', () => {
  it('applies once under concurrent runners, is idempotent, and detects tampering', async () => {
    const results = await Promise.all([migratePostgres(url!), migratePostgres(url!), migratePostgres(url!)]);
    expect(results.flatMap((r) => r.applied).sort()).toEqual(MIGRATIONS.map((m) => m.id).sort());
    expect((await migratePostgres(url!)).applied).toEqual([]);

    const client = new pg.Client({ connectionString: url });
    await client.connect();
    const ex = { exec: async (s: string) => void (await client.query(s)), query: async <T,>(s: string, p?: unknown[]) => (await client.query(s, p)).rows as T[] };
    await expect(runMigrations(ex, [{ ...MIGRATIONS[0]!, sql: MIGRATIONS[0]!.sql + '\n-- edited' }])).rejects.toThrow(/MIGRATION_TAMPERED/);
    const cols = await client.query("SELECT column_name FROM information_schema.columns WHERE table_name='projects' AND column_name='monthly_reserved_cents'");
    expect(cols.rowCount).toBe(1);
    await client.end();
  });
});
