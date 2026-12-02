import { createHash } from 'node:crypto';
import pg from 'pg';
import { recordAnomaly } from '../anomalies.ts';
import { withTransaction } from '../db.ts';
import { parseBelpexCsv } from './parseBelpexCsv.ts';

const MARKET_ZONE = 'BE';

// Importe un fichier de prix Belpex. Tout se passe dans UNE transaction : l'import, les prix
// et les anomalies sont enregistrés ensemble, ou pas du tout.
// Rejouable : les prix sont « upsertés » (un prix par zone et par quart d'heure, le dernier
// import fait foi) et les anomalies aussi (voir recordAnomaly).
export async function importPrices(pool: pg.Pool, fileName: string, text: string) {
  // Lève une erreur si le fichier est douteux : dans ce cas, rien n'est écrit.
  const { prices, report, anomalies } = parseBelpexCsv(text);
  const sha256 = createHash('sha256').update(text).digest('hex');

  await withTransaction(pool, async (client) => {
    const inserted = await client.query(
      'INSERT INTO price_import (file_name, file_sha256, report) VALUES ($1, $2, $3) RETURNING id',
      [fileName, sha256, report],
    );
    const importId = inserted.rows[0].id;

    // Une requête par prix : 195 requêtes dans une transaction locale, quelques millisecondes.
    // Pour des fichiers bien plus gros, on enverrait tout en une requête (unnest).
    for (const price of prices) {
      await client.query(
        `INSERT INTO market_price (zone, ts, price_eur_mwh, import_id) VALUES ($1, $2, $3, $4)
         ON CONFLICT (zone, ts) DO UPDATE
           SET price_eur_mwh = EXCLUDED.price_eur_mwh, import_id = EXCLUDED.import_id`,
        [MARKET_ZONE, new Date(price.ts), price.priceEurMwh, importId],
      );
    }

    for (const anomaly of anomalies) {
      await recordAnomaly(client, { source: 'belpex_csv', subject: MARKET_ZONE, ...anomaly });
    }
  });

  return report;
}
