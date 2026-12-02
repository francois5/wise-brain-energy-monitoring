// Applique les fichiers de backend/migrations/ qui ne l'ont pas encore été, dans l'ordre
// de leur nom (001_, 002_…). Chaque fichier passe dans une transaction : tout ou rien.
// La table schema_migrations retient ceux déjà appliqués : relancer ne refait rien.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../config.ts';
import { createPool } from '../db.ts';

const migrationsDir = path.join(import.meta.dirname, '../../migrations');

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);

await pool.query(`
  CREATE TABLE IF NOT EXISTS schema_migrations (
    name       text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )
`);

const applied = await pool.query('SELECT name FROM schema_migrations');
const alreadyApplied = new Set(applied.rows.map((row) => row.name));

const files = (await readdir(migrationsDir)).filter((name) => name.endsWith('.sql')).sort();

for (const file of files) {
  if (alreadyApplied.has(file)) continue;

  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    await client.query('COMMIT');
    console.log(`migration appliquée : ${file}`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

console.log('base à jour');
await pool.end();
