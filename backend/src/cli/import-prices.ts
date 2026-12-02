// Importe le fichier de prix passé en argument, puis affiche le rapport.
// Usage : node src/cli/import-prices.ts ../donnees/belpex_day_ahead_BE.csv
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../config.ts';
import { createPool } from '../db.ts';
import { wallTime } from '../domain/time.ts';
import { importPrices } from '../prices/importPrices.ts';

const filePath = process.argv[2];
if (!filePath) {
  console.error('usage : import-prices <fichier.csv>');
  process.exit(1);
}

const pool = createPool(loadConfig().DATABASE_URL);
try {
  const fileName = path.basename(filePath);
  const report = await importPrices(pool, fileName, await readFile(filePath, 'utf8'));

  console.log(`prix importés depuis ${fileName} :`);
  console.log(
    `  ${report.rowsRead} lignes lues · ${report.pricesKept} prix enregistrés · ` +
      `${report.duplicatesIgnored} doublon(s) exact(s) ignoré(s) · ${report.repeatedHoursResolved} heures répétées levées`,
  );
  for (const ts of report.missingQuarterHours) {
    const local = wallTime(Date.parse(ts), 'Europe/Brussels');
    console.log(`  attention : pas de prix pour ${local} (Bruxelles) ; ce quart d'heure ne sera pas valorisé`);
  }
} catch (error) {
  console.error(`import refusé : ${error instanceof Error ? error.message : error}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
