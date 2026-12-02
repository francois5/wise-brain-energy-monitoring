// Lit l'export CSV des prix Belpex day-ahead. Fonction PURE : du texte en entrée, des prix,
// un rapport et des anomalies en sortie, sans base de données (donc facile à tester).
//
// Format attendu, ligne par ligne :   24/10/2026;00:00;79,62
//   - date et heure murales de BRUXELLES, sans décalage horaire ;
//   - prix en €/MWh avec une virgule décimale, éventuellement négatif.
//
// Règle générale : mieux vaut refuser un fichier douteux qu'importer un prix faux.

import { sequenceToUtc } from '../domain/time.ts';

const HEADER = 'Date;Heure;Prix (EUR/MWh)';
const MARKET_TIME_ZONE = 'Europe/Brussels';
const QUARTER_MS = 15 * 60_000;

// jj/mm/aaaa ; HH:MM (un quart d'heure exact) ; prix à 2 décimales, virgule, signe moins éventuel
const LINE = /^(\d{2})\/(\d{2})\/(\d{4});([01]\d|2[0-3]):(00|15|30|45);(-?\d+),(\d{2})$/;

export function parseBelpexCsv(text: string) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== HEADER) {
    throw new Error(`En-tête inattendu : « ${lines[0]} » (attendu : « ${HEADER} »)`);
  }

  // 1. Lire chaque ligne, au format strict.
  const rows = [];
  for (const [index, line] of lines.entries()) {
    if (index === 0 || line === '') continue; // l'en-tête, et la ligne vide de fin de fichier
    const match = LINE.exec(line);
    if (!match) throw new Error(`Ligne ${index + 1} illisible : « ${line} »`);

    const [, day, month, year, hour, minute, units, cents] = match;
    rows.push({
      lineNumber: index + 1, // numéro de ligne dans le fichier (l'en-tête est la ligne 1)
      localTime: `${year}-${month}-${day}T${hour}:${minute}:00`,
      // Le prix reste du TEXTE ("79.62") jusqu'à PostgreSQL (numeric) : jamais de nombre à
      // virgule flottante, donc jamais d'erreur d'arrondi.
      price: `${units}.${cents}`,
    });
  }

  // 2. Heures murales → instants, avec la règle de l'ordre (voir domain/time.ts).
  const { instants, anomalies: timeAnomalies } = sequenceToUtc(
    rows.map((row) => row.localTime),
    MARKET_TIME_ZONE,
  );

  const prices = [];
  const anomalies = [];
  let duplicatesIgnored = 0;

  for (const [index, row] of rows.entries()) {
    const ts = instants[index] ?? null;
    if (ts !== null) {
      prices.push({ ts, priceEurMwh: row.price });
      continue;
    }

    // Ligne rejetée par la règle de l'ordre : doublon de la ligne précédente, ou erreur.
    const previous = rows[index - 1];
    if (previous?.localTime !== row.localTime) {
      throw new Error(
        `Ligne ${row.lineNumber} : ${row.localTime} n'existe pas à Bruxelles ou n'est pas après la ligne précédente`,
      );
    }
    if (previous.price !== row.price) {
      throw new Error(
        `Lignes ${previous.lineNumber} et ${row.lineNumber} : deux prix différents pour ${row.localTime} ` +
          `(${previous.price} et ${row.price}), impossible de savoir lequel est juste`,
      );
    }
    // Doublon exact : la même information deux fois, on la garde une fois.
    duplicatesIgnored++;
    anomalies.push({
      kind: 'duplicate_row',
      severity: 'warning',
      ts: prices.at(-1)?.ts ?? null,
      details: { lines: [previous.lineNumber, row.lineNumber], localTime: row.localTime, price: row.price },
    });
  }

  // Les heures répétées levées grâce à l'ordre : rien d'anormal, mais on en garde la trace.
  const repeatedHours = timeAnomalies.filter((anomaly) => anomaly.kind === 'repeated_hour');
  for (const anomaly of repeatedHours) {
    anomalies.push({ kind: 'repeated_hour', severity: 'info', ts: instants[anomaly.index] ?? null, details: {} });
  }

  // 3. Contrôler la grille : chaque quart d'heure entre le premier et le dernier prix doit être là.
  //    Un quart d'heure manquant est signalé, jamais inventé (pas d'interpolation).
  const missing = [];
  let previousTs = null;
  for (const { ts } of prices) {
    if (previousTs !== null) {
      for (let gap = previousTs + QUARTER_MS; gap < ts; gap += QUARTER_MS) missing.push(gap);
    }
    previousTs = ts;
  }
  for (const ts of missing) {
    anomalies.push({ kind: 'missing_price', severity: 'warning', ts, details: {} });
  }

  const report = {
    rowsRead: rows.length,
    pricesKept: prices.length,
    duplicatesIgnored,
    repeatedHoursResolved: repeatedHours.length,
    missingQuarterHours: missing.map((ts) => new Date(ts).toISOString()),
  };

  return { prices, report, anomalies };
}
