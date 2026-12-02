import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool } from './db.ts';

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const fees = {
  withdrawalEurPerMwh: config.WITHDRAWAL_FEE_EUR_PER_MWH,
  injectionEurPerMwh: config.INJECTION_FEE_EUR_PER_MWH,
};
const app = buildApp({ pool, fees }, true); // true = journaux activés

// Dans Docker, `docker compose stop` envoie SIGTERM : on termine les requêtes en cours, puis on ferme.
process.once('SIGTERM', async () => {
  await app.close();
  await pool.end();
  process.exit(0);
});

await app.listen({ port: config.PORT, host: config.HOST });
