// Les requêtes de lecture du catalogue : organisations, sites, état de la synchro.
import pg from 'pg';

export async function listOrganisations(db: pg.Pool) {
  const result = await db.query('SELECT id, name FROM organisation ORDER BY name');
  return result.rows;
}

export async function getOrganisation(db: pg.Pool, orgId: string) {
  const result = await db.query('SELECT id, name FROM organisation WHERE id = $1', [orgId]);
  return result.rows[0] ?? null;
}

// Les sites d'une organisation, avec les jours (du site) couverts par des mesures :
// le front s'en sert pour borner les dates proposées.
export async function listSites(db: pg.Pool, orgId: string) {
  const result = await db.query(
    `SELECT site.id, site.name, site.timezone,
            to_char(min(reading.ts) AT TIME ZONE site.timezone, 'YYYY-MM-DD') AS data_from,
            to_char(max(reading.ts) AT TIME ZONE site.timezone, 'YYYY-MM-DD') AS data_to
     FROM site
     LEFT JOIN meter ON meter.site_id = site.id
     LEFT JOIN consumption_reading AS reading ON reading.meter_id = meter.id
     WHERE site.organisation_id = $1
     GROUP BY site.id
     ORDER BY site.name`,
    [orgId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    timezone: row.timezone,
    dataRange: row.data_from === null ? null : { from: row.data_from, to: row.data_to },
  }));
}

// Un site, SEULEMENT s'il appartient à cette organisation : sinon null (et l'API répond 404).
// C'est ici que se joue l'isolation entre clients.
export async function getSiteOfOrganisation(db: pg.Pool, orgId: string, siteId: string) {
  const result = await db.query(
    'SELECT id, name, timezone FROM site WHERE id = $1 AND organisation_id = $2',
    [siteId, orgId],
  );
  return result.rows[0] ?? null;
}

// Où en est la synchro du site : dernière synchro réussie, et jusqu'où les données sont arrivées.
export async function getSyncStatus(db: pg.Pool, siteId: string) {
  const result = await db.query(
    `SELECT max(sync_state.last_success_at) AS last_sync_at, min(sync_state.synced_until) AS synced_until
     FROM meter JOIN sync_state ON sync_state.meter_id = meter.id
     WHERE meter.site_id = $1`,
    [siteId],
  );
  const row = result.rows[0];
  return {
    lastSyncAt: row?.last_sync_at ? row.last_sync_at.toISOString() : null,
    syncedUntil: row?.synced_until ? row.synced_until.toISOString() : null,
  };
}
