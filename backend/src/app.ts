import Fastify from 'fastify';
import pg from 'pg';
import { registerRoutes } from './routes.ts';

// Construit l'application sans la démarrer : les tests l'interrogent avec `app.inject()`,
// sans ouvrir de port réseau.
export function buildApp(
  deps: { pool: pg.Pool; fees: { withdrawalEurPerMwh: number; injectionEurPerMwh: number } },
  logger = false,
) {
  const app = Fastify({ logger });
  registerRoutes(app, deps);
  return app;
}
