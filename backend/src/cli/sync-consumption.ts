// La synchro EMS → base, en boucle : un passage toutes les SYNC_INTERVAL_SECONDS secondes.
// Usage : node src/cli/sync-consumption.ts          (en boucle, comme dans docker compose)
//         node src/cli/sync-consumption.ts --once   (un seul passage, pratique pour tester)
import { setTimeout as sleep } from 'node:timers/promises';
import { loadConfig } from '../config.ts';
import { createPool } from '../db.ts';
import { createEmsClient } from '../ems/emsClient.ts';
import { syncOnce } from '../ems/syncConsumption.ts';

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const ems = createEmsClient(config.EMS_BASE_URL, config.EMS_TOKEN);
const once = process.argv.includes('--once');

// Dans Docker, `docker compose stop` envoie SIGTERM : on s'arrête proprement, tout de suite.
process.once('SIGTERM', () => process.exit(0));

while (true) {
  try {
    await syncOnce(pool, ems);
  } catch (error) {
    // EMS injoignable, base indisponible… : on le dit, et on réessaie au prochain passage.
    console.error(`synchro : ${error instanceof Error ? error.message : error}`);
  }
  if (once) break;
  await sleep(config.SYNC_INTERVAL_SECONDS * 1000);
}

await pool.end();
