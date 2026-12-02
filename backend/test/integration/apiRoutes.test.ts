// TESTS D'INTÉGRATION DE L'API : routes, validation des paramètres, isolation des organisations.
// Ils interrogent l'API (app.inject) contre la vraie base PostgreSQL.
// Prérequis : base migrée, prix importés, synchro faite après l'arrivée des données tardives
// (voir README). Lancement : npm run test:integration
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createPool } from '../../src/db.ts';

const pool = createPool(loadConfig().DATABASE_URL);
const app = buildApp({ pool, fees: { withdrawalEurPerMwh: 9, injectionEurPerMwh: 6 } });
afterAll(async () => {
  await app.close();
  await pool.end();
});

const get = (url: string) => app.inject({ method: 'GET', url });
const BRASSERIE = '/api/organisations/org-brasserie/sites/site-production/series';

describe('catalogue', () => {
  it('GET /api/health : 200 quand la base répond', async () => {
    const response = await get('/api/health');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('GET /api/organisations : les 2 organisations de l’EMS', async () => {
    expect((await get('/api/organisations')).json()).toEqual([
      { id: 'org-brasserie', name: 'Brasserie du Canal' },
      { id: 'org-logistique', name: 'Logistique Meuse' },
    ]);
  });

  it('GET …/sites : les sites de l’organisation, avec les jours couverts', async () => {
    expect((await get('/api/organisations/org-brasserie/sites')).json()).toEqual([
      {
        id: 'site-production',
        name: 'Site de production',
        timezone: 'Europe/Brussels',
        dataRange: { from: '2026-10-24', to: '2026-10-25' },
      },
    ]);
  });

  it('organisation inconnue : 404', async () => {
    expect((await get('/api/organisations/org-inconnue/sites')).statusCode).toBe(404);
  });
});

describe('série : isolation et validation', () => {
  it('le site d’une AUTRE organisation : 404, comme un site inexistant', async () => {
    const autre = await get('/api/organisations/org-brasserie/sites/site-liege/series?from=2026-10-24&to=2026-10-25');
    const inexistant = await get('/api/organisations/org-brasserie/sites/site-x/series?from=2026-10-24&to=2026-10-25');
    expect(autre.statusCode).toBe(404);
    expect(autre.json()).toEqual(inexistant.json());
  });

  it.each([
    ['date mal formée', '?from=24/10/2026&to=2026-10-25'],
    ['date manquante', '?from=2026-10-24'],
    ['from après to', '?from=2026-10-25&to=2026-10-24'],
    ['granularité inconnue', '?from=2026-10-24&to=2026-10-25&granularity=semaine'],
    ['trop de jours en heure', '?from=2026-01-01&to=2026-03-01&granularity=heure'],
  ])('%s : 400 avec le détail', async (_cas, query) => {
    const response = await get(BRASSERIE + query);
    expect(response.statusCode).toBe(400);
    expect(response.json().details.length).toBeGreaterThan(0);
  });
});

describe('série : forme de la réponse', () => {
  it('jour : 2 points, période avec le décalage du site, frais et état des données', async () => {
    const body = (await get(`${BRASSERIE}?from=2026-10-24&to=2026-10-25&granularity=jour`)).json();

    expect(body.organisation).toEqual({ id: 'org-brasserie', name: 'Brasserie du Canal' });
    expect(body.period).toEqual({
      from: '2026-10-24',
      to: '2026-10-25',
      start: '2026-10-24T00:00:00+02:00',
      end: '2026-10-26T00:00:00+01:00', // le dimanche dure 25 h
    });
    expect(body.fees).toEqual({ withdrawalEurPerMwh: 9, injectionEurPerMwh: 6 });
    expect(body.points).toHaveLength(2);
    expect(body.dataStatus.provisional).toBe(false);
  });

  it('heure : 49 points (24 + 25), dont deux « 02:00 » distincts', async () => {
    const body = (await get(`${BRASSERIE}?from=2026-10-24&to=2026-10-25&granularity=heure`)).json();
    const starts = body.points.map((point: { start: string }) => point.start);

    expect(starts).toHaveLength(49);
    expect(starts).toContain('2026-10-25T02:00:00+02:00');
    expect(starts).toContain('2026-10-25T02:00:00+01:00');
  });
});
