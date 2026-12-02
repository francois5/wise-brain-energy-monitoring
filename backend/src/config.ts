import { z } from 'zod';

// Toute la configuration passe par des variables d'environnement, validées au démarrage :
// une valeur absurde arrête le programme tout de suite, avec un message clair.
// Les valeurs par défaut permettent de lancer le backend en local sans fichier .env
// (base et faux EMS démarrés par `docker compose up db faux-ems`).
const schema = z.object({
  // Une variable d'environnement est toujours du texte : `coerce` la convertit en nombre.
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().default('postgres://wise:wise@localhost:5432/wise'),
  EMS_BASE_URL: z.string().default('http://localhost:4010'),
  EMS_TOKEN: z.string().default('wise-ems-demo'),
  SYNC_INTERVAL_SECONDS: z.coerce.number().positive().default(30),
  // Frais du case, ajoutés au prix du marché : soutirage = prix + 9 ; injection = prix − 6 (€/MWh).
  WITHDRAWAL_FEE_EUR_PER_MWH: z.coerce.number().default(9),
  INJECTION_FEE_EUR_PER_MWH: z.coerce.number().default(6),
});

export function loadConfig() {
  return schema.parse(process.env);
}
