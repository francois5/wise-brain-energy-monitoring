// Les routes de l'API. Tout ce qui entre (paramètres d'URL, query string) est validé par zod :
// une valeur invalide donne une 400 claire, jamais une erreur SQL.
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { z } from 'zod';
import { getOrganisation, getSiteOfOrganisation, getSyncStatus, listOrganisations, listSites } from './catalogRepository.ts';
import { getSeries } from './series/seriesRepository.ts';

const DAY_MS = 24 * 60 * 60 * 1000;

// Granularité : les mots de l'énoncé (heure, jour) et leur équivalent anglais, traduits pour SQL.
const toSqlGranularity = (granularity: string) => (granularity === 'heure' || granularity === 'hour' ? 'hour' : 'day');
const MAX_DAYS = { hour: 31, day: 366 }; // borne la taille de la réponse

const orgParams = z.object({ orgId: z.string() });
const siteParams = z.object({ orgId: z.string(), siteId: z.string() });

const seriesQuery = z
  .object({
    from: z.iso.date(), // 'AAAA-MM-JJ' : un jour DU SITE
    to: z.iso.date(), // inclus
    granularity: z.enum(['heure', 'jour', 'hour', 'day']).default('jour'),
  })
  .refine((q) => q.from <= q.to, { message: '`from` doit être avant ou égal à `to`', path: ['to'] })
  .refine((q) => (Date.parse(q.to) - Date.parse(q.from)) / DAY_MS + 1 <= MAX_DAYS[toSqlGranularity(q.granularity)], {
    message: 'période trop longue (31 jours au plus en heure, 366 en jour)',
    path: ['to'],
  });

export function registerRoutes(
  app: FastifyInstance,
  deps: { pool: pg.Pool; fees: { withdrawalEurPerMwh: number; injectionEurPerMwh: number } },
) {
  const { pool, fees } = deps;

  // Une erreur de validation zod devient une 400, avec le détail des champs en cause.
  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) {
      return reply.code(400).send({
        error: 'bad_request',
        message: 'paramètres invalides',
        details: error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
      });
    }
    app.log.error(error);
    return reply.code(500).send({ error: 'internal_error', message: 'erreur interne' });
  });

  // Vivacité : l'API répond ET joint la base.
  app.get('/api/health', async () => {
    await pool.query('SELECT 1');
    return { status: 'ok' };
  });

  app.get('/api/organisations', async () => listOrganisations(pool));

  app.get('/api/organisations/:orgId/sites', async (request, reply) => {
    const { orgId } = orgParams.parse(request.params);
    if (!(await getOrganisation(pool, orgId))) {
      return reply.code(404).send({ error: 'not_found', message: 'organisation inconnue' });
    }
    return listSites(pool, orgId);
  });

  app.get('/api/organisations/:orgId/sites/:siteId/series', async (request, reply) => {
    const { orgId, siteId } = siteParams.parse(request.params);
    const query = seriesQuery.parse(request.query);

    const organisation = await getOrganisation(pool, orgId);
    const site = organisation ? await getSiteOfOrganisation(pool, orgId, siteId) : null;
    if (!organisation || !site) {
      // Même réponse pour un site inexistant et pour le site d'une AUTRE organisation :
      // on ne révèle pas l'existence des sites des autres clients.
      return reply.code(404).send({ error: 'not_found', message: 'site inconnu pour cette organisation' });
    }

    const series = await getSeries(pool, site, {
      from: query.from,
      to: query.to,
      granularity: toSqlGranularity(query.granularity),
      withdrawalFee: fees.withdrawalEurPerMwh,
      injectionFee: fees.injectionEurPerMwh,
    });
    const sync = await getSyncStatus(pool, site.id);
    const periodEnd = series.totals?.end ?? null;

    return {
      organisation,
      site,
      period: { from: query.from, to: query.to, start: series.totals?.start ?? null, end: periodEnd },
      granularity: query.granularity,
      fees,
      totals: series.totals,
      points: series.points,
      dataStatus: {
        ...sync,
        // Provisoire : la synchro n'a pas encore reçu de données jusqu'à la fin de la période
        // (juste après le démarrage, l'EMS n'a pas encore publié les dernières heures).
        provisional:
          sync.syncedUntil === null || periodEnd === null || Date.parse(sync.syncedUntil) < Date.parse(periodEnd),
      },
    };
  });
}
