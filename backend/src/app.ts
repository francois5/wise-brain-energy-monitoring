import Fastify from 'fastify';

// Construit l'application sans la démarrer : les tests l'interrogent avec `app.inject()`,
// sans ouvrir de port réseau.
export function buildApp(logger = false) {
  const app = Fastify({ logger });

  app.get('/api/health', async () => ({ status: 'ok' }));

  return app;
}
