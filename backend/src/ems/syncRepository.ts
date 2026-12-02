// Les requêtes SQL de la synchro. Tout est « upsert » : rejouer ne crée jamais de doublon.
import pg from 'pg';
import type { EmsMeter } from './emsClient.ts'; // TS : `import type` importe seulement un type (effacé à l'exécution)

type Db = pg.Pool | pg.PoolClient; // TS : un nom court pour « le pool ou une connexion »

// Référentiel : organisation, site et compteur, tels que l'EMS les décrit (pas de liste codée
// en dur : un nouveau compteur apparaîtrait tout seul).
export async function upsertMeter(db: Db, meter: EmsMeter) {
  await db.query(
    `INSERT INTO organisation (id, name) VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
    [meter.organisation.id, meter.organisation.name],
  );
  await db.query(
    `INSERT INTO site (id, organisation_id, name, timezone) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE
       SET organisation_id = EXCLUDED.organisation_id, name = EXCLUDED.name, timezone = EXCLUDED.timezone`,
    [meter.site.id, meter.organisation.id, meter.site.name, meter.site.timezone],
  );
  await db.query(
    `INSERT INTO meter (id, site_id, clock_timezone, interval_minutes) VALUES ($1, $2, $3, $4)
     ON CONFLICT (id) DO UPDATE
       SET site_id = EXCLUDED.site_id, clock_timezone = EXCLUDED.clock_timezone,
           interval_minutes = EXCLUDED.interval_minutes`,
    [meter.id, meter.site.id, meter.clock_timezone, meter.interval_minutes],
  );
}

// Une mesure, avec la PRIORITÉ DE QUALITÉ : la ligne déjà en base (`existing`) n'est remplacée
// que si la nouvelle est au moins aussi bonne ('error' < 'estimated' < 'measured', l'ordre de
// l'enum) et différente. Une mesure n'est donc jamais dégradée en estimation, même si l'EMS
// redémarre et resert ses valeurs provisoires.
// EXCLUDED (nom imposé par PostgreSQL) = la ligne qu'on essayait d'insérer, mise de côté par le
// conflit sur la clé (meter_id, ts).
// Renvoie true si la ligne a été insérée ou modifiée.
export async function upsertReading(
  db: Db,
  meterId: string,
  reading: { ts: number; powerW: number | null; quality: string; sourceTs: string },
) {
  const result = await db.query(
    `INSERT INTO consumption_reading AS existing (meter_id, ts, power_w, quality, source_ts)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (meter_id, ts) DO UPDATE
       SET power_w = EXCLUDED.power_w, quality = EXCLUDED.quality,
           source_ts = EXCLUDED.source_ts, synced_at = now()
     WHERE EXCLUDED.quality >= existing.quality
       AND (existing.power_w, existing.quality) IS DISTINCT FROM (EXCLUDED.power_w, EXCLUDED.quality)`,
    [meterId, new Date(reading.ts), reading.powerW, reading.quality, reading.sourceTs],
  );
  return result.rowCount === 1;
}

// Le plus ancien point non définitif (estimé ou en erreur) depuis `sinceMs`, ou null.
export async function oldestPendingMs(db: Db, meterId: string, sinceMs: number) {
  const result = await db.query(
    `SELECT min(ts) AS ts FROM consumption_reading
     WHERE meter_id = $1 AND quality <> 'measured' AND ts >= $2`,
    [meterId, new Date(sinceMs)],
  );
  const ts = result.rows[0]?.ts;
  return ts ? ts.getTime() : null; // pg renvoie un timestamptz sous forme de Date JavaScript
}

// L'état de synchro d'un compteur, ou l'état « jamais synchronisé ».
export async function getSyncState(db: Db, meterId: string) {
  const result = await db.query(
    'SELECT synced_until, revision_attempts, next_revision_at FROM sync_state WHERE meter_id = $1',
    [meterId],
  );
  const row = result.rows[0];
  return {
    syncedUntilMs: row?.synced_until ? row.synced_until.getTime() : null,
    revisionAttempts: row?.revision_attempts ?? 0,
    nextRevisionAtMs: row?.next_revision_at ? row.next_revision_at.getTime() : null,
  };
}

// Enregistre un passage réussi. GREATEST garantit en SQL que le marque-page NE RECULE JAMAIS
// (et GREATEST ignore un ancien marque-page NULL).
export async function saveSyncSuccess(
  db: Db,
  meterId: string,
  state: { syncedUntilMs: number; revisionAttempts: number; nextRevisionAtMs: number | null; quotaRemaining: number | null },
) {
  await db.query(
    `INSERT INTO sync_state
       (meter_id, synced_until, last_success_at, revision_attempts, next_revision_at, quota_remaining, last_error)
     VALUES ($1, $2, now(), $3, $4, $5, NULL)
     ON CONFLICT (meter_id) DO UPDATE
       SET synced_until = GREATEST(sync_state.synced_until, EXCLUDED.synced_until),
           last_success_at = now(),
           revision_attempts = EXCLUDED.revision_attempts,
           next_revision_at = EXCLUDED.next_revision_at,
           quota_remaining = EXCLUDED.quota_remaining,
           last_error = NULL`,
    [
      meterId,
      new Date(state.syncedUntilMs),
      state.revisionAttempts,
      state.nextRevisionAtMs === null ? null : new Date(state.nextRevisionAtMs),
      state.quotaRemaining,
    ],
  );
}

// Enregistre un échec, sans toucher au marque-page.
export async function saveSyncError(db: Db, meterId: string, message: string) {
  await db.query(
    `INSERT INTO sync_state (meter_id, last_error) VALUES ($1, $2)
     ON CONFLICT (meter_id) DO UPDATE SET last_error = EXCLUDED.last_error`,
    [meterId, message],
  );
}
