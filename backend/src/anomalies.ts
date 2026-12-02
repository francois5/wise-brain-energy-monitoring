import pg from 'pg';

// Écrit une anomalie d'ingestion dans le journal data_anomaly (voir 001_init.sql).
// Idempotent : si la même anomalie (source, kind, subject, ts) existe déjà, on met seulement
// à jour last_seen_at et les détails. Rejouer un import ne crée donc aucun doublon.
//
// TS : `{ source: string; … }` décrit la forme de l'objet attendu en paramètre ;
// `string | null` = du texte, ou null.
export async function recordAnomaly(
  db: pg.Pool | pg.PoolClient, // TS : le pool OU une connexion prise dans une transaction
  anomaly: {
    source: string; // 'belpex_csv', 'ems_sync'
    kind: string;
    severity: string; // 'info', 'warning' ou 'error' (vérifié par la base)
    subject: string | null;
    ts: number | null; // instant en millisecondes, ou null si l'anomalie ne vise pas un quart d'heure
    details: object;
  },
) {
  await db.query(
    `INSERT INTO data_anomaly (source, kind, severity, subject, ts, details)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (source, kind, subject, ts) DO UPDATE
       SET severity = EXCLUDED.severity, details = EXCLUDED.details, last_seen_at = now()`,
    [
      anomaly.source,
      anomaly.kind,
      anomaly.severity,
      anomaly.subject,
      anomaly.ts === null ? null : new Date(anomaly.ts),
      anomaly.details,
    ],
  );
}
