import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { toLocalIso } from '../domain/time.ts';

// La requête est dans un vrai fichier .sql : lisible, et testable telle quelle dans psql.
const SERIES_SQL = readFileSync(path.join(import.meta.dirname, 'series.sql'), 'utf8');

// node-postgres renvoie les `numeric` et les `count` sous forme de TEXTE, pour ne rien perdre
// en précision. On les convertit ici, en gardant null (= inconnu) tel quel.
// Attention : Number(null) vaut 0, d'où le test explicite.
const toNumber = (value: string | null) => (value === null ? null : Number(value));

export async function getSeries(
  db: pg.Pool,
  site: { id: string; timezone: string },
  query: {
    from: string; // 'AAAA-MM-JJ', premier jour (du site)
    to: string; // 'AAAA-MM-JJ', dernier jour, inclus
    granularity: 'hour' | 'day';
    withdrawalFee: number;
    injectionFee: number;
  },
) {
  const result = await db.query(SERIES_SQL, [
    site.id,
    query.from,
    query.to,
    query.granularity,
    query.withdrawalFee,
    query.injectionFee,
  ]);

  const rows = result.rows.map((row) => ({
    start: toLocalIso(row.start_ts.getTime(), site.timezone),
    end: toLocalIso(row.end_ts.getTime(), site.timezone),
    withdrawnKwh: toNumber(row.withdrawn_kwh),
    injectedKwh: toNumber(row.injected_kwh),
    withdrawalCostEur: toNumber(row.withdrawal_cost_eur),
    injectionValueEur: toNumber(row.injection_value_eur),
    avgMarketPriceEurPerMwh: toNumber(row.avg_market_price_eur_mwh),
    coverage: {
      expected: Number(row.q_expected),
      measured: Number(row.q_measured),
      estimated: Number(row.q_estimated),
      error: Number(row.q_error),
      missing: Number(row.q_missing),
      priced: Number(row.q_priced),
    },
  }));

  // La requête renvoie le total en dernier (ORDER BY is_total).
  const totals = rows.pop();
  return { totals, points: rows };
}
