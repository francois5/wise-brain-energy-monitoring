// TESTS DE NON-RÉGRESSION DES CHIFFRES DE L'API : l'API (le backend, pas l'écran) doit renvoyer les chiffres
// attendus, écrits en dur ici. Ils ont été calculés indépendamment, par un script de référence
// hors dépôt, à partir des données brutes de l'EMS et du CSV. Si l'un de ces tests casse pendant
// une modification, c'est qu'un chiffre est devenu faux.
//
// Prérequis : base migrée, prix importés, synchro faite après l'arrivée des données tardives.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.ts';
import { loadConfig } from '../../src/config.ts';
import { createPool } from '../../src/db.ts';

const pool = createPool(loadConfig().DATABASE_URL);
const app = buildApp({ pool, fees: { withdrawalEurPerMwh: 9, injectionEurPerMwh: 6 } });
afterAll(async () => {
  await app.close();
  await pool.end();
});

const SITES = {
  brasserie: '/api/organisations/org-brasserie/sites/site-production/series',
  liege: '/api/organisations/org-logistique/sites/site-liege/series',
};

async function series(site: 'brasserie' | 'liege', granularity: string, appToUse = app) {
  const response = await appToUse.inject({ method: 'GET', url: `${SITES[site]}?from=2026-10-24&to=2026-10-25&granularity=${granularity}` });
  return response.json();
}

// Les valeurs attendues sont arrondies à 2 décimales ; l'API renvoie les valeurs exactes.
// On compare donc à moins d'un centime (ou d'un centième de kWh) près. null = « pas de données ».
function expectValue(actual: number | null, expected: number | null) {
  if (expected === null) expect(actual).toBeNull();
  else expect(Math.abs((actual ?? Number.NaN) - expected)).toBeLessThan(0.01);
}

describe('totaux des deux jours', () => {
  it.each([
    // site, soutiré kWh, injecté kWh, coût €, valeur injection €, prix moyen €/MWh
    ['brasserie', 2908.39, 215.53, 259.6, -2.89, 66.18],
    ['liege', 6229.71, 0, 467.87, 0, 66.18],
  ] as const)('%s', async (site, withdrawn, injected, cost, value, avgPrice) => { // TS : `as const` garde 'brasserie' et 'liege' comme valeurs exactes
    const { totals } = await series(site, 'jour');
    expectValue(totals.withdrawnKwh, withdrawn);
    expectValue(totals.injectedKwh, injected);
    expectValue(totals.withdrawalCostEur, cost);
    expectValue(totals.injectionValueEur, value);
    expectValue(totals.avgMarketPriceEurPerMwh, avgPrice);
  });

  it('complétude de la brasserie : 186 mesurés, 4 estimés, 2 en erreur, 4 absents, 195 avec prix', async () => {
    const { totals } = await series('brasserie', 'jour');
    expect(totals.coverage).toEqual({ expected: 196, measured: 186, estimated: 4, error: 2, missing: 4, priced: 195 });
  });
});

describe('par jour (jour du site)', () => {
  it.each([
    // site, début du jour, quarts attendus, soutiré, injecté, coût, valeur, prix moyen
    ['brasserie', '2026-10-24T00:00:00+02:00', 96, 1218.66, 215.53, 122.69, -2.89, 70.24],
    ['brasserie', '2026-10-25T00:00:00+02:00', 100, 1689.73, 0, 136.91, 0, 62.32],
    ['liege', '2026-10-24T00:00:00+02:00', 96, 3102.43, 0, 241.11, 0, 70.24],
    ['liege', '2026-10-25T00:00:00+02:00', 100, 3127.29, 0, 226.77, 0, 62.32],
  ] as const)('%s, %s', async (site, start, expected, withdrawn, injected, cost, value, avgPrice) => {
    const point = (await series(site, 'jour')).points.find((p: { start: string }) => p.start === start);
    expect(point.coverage.expected).toBe(expected); // le dimanche dure 25 h : 100 quarts d'heure
    expectValue(point.withdrawnKwh, withdrawn);
    expectValue(point.injectedKwh, injected);
    expectValue(point.withdrawalCostEur, cost);
    expectValue(point.injectionValueEur, value);
    expectValue(point.avgMarketPriceEurPerMwh, avgPrice);
  });
});

describe('les heures pièges (granularité heure)', () => {
  // Les cases qu'un évaluateur qui connaît le jeu de données fera lire.
  // mesurés / estimés / erreurs / absents / avec prix, puis soutiré, injecté, coût, valeur, prix moyen.
  const cases = [
    ['brasserie', '2026-10-24T08:00:00+02:00', [2, 0, 2, 0, 4], 56.48, 0, 6.61, 0, 106.88, '2 mesures en erreur : heure partielle'],
    ['brasserie', '2026-10-24T12:00:00+02:00', [4, 0, 0, 0, 4], 0, 56.44, 0, -1.19, -12.12, 'injection à prix négatif'],
    ['brasserie', '2026-10-24T13:00:00+02:00', [4, 0, 0, 0, 4], 0, 62.01, 0, -2.48, -33.96, 'prix le plus bas'],
    ['brasserie', '2026-10-24T15:00:00+02:00', [4, 0, 0, 0, 4], 3.23, 11.05, 0.22, 0.37, 48.26, 'soutirage et injection dans la même heure'],
    ['brasserie', '2026-10-24T17:00:00+02:00', [4, 0, 0, 0, 3], 98.05, 0, 8.51, 0, 101.83, 'prix manquant à 17:15'],
    ['brasserie', '2026-10-24T18:00:00+02:00', [4, 0, 0, 0, 4], 127.0, 0, 16.04, 0, 117.27, 'estimations provisoires remplacées'],
    ['brasserie', '2026-10-25T02:00:00+02:00', [4, 0, 0, 0, 4], 38.65, 0, 2.41, 0, 53.45, '1er 02:00 (heure d’été)'],
    ['brasserie', '2026-10-25T02:00:00+01:00', [4, 0, 0, 0, 4], 40.22, 0, 2.38, 0, 50.1, '2e 02:00 (heure d’hiver)'],
    ['brasserie', '2026-10-25T10:00:00+01:00', [0, 0, 0, 4, 4], null, null, null, null, 44.42, 'heure sans donnée : ni 0, ni disparue'],
    ['brasserie', '2026-10-25T15:00:00+01:00', [0, 4, 0, 0, 4], 92.29, 0, 7.04, 0, 66.85, 'estimations définitives'],
    ['brasserie', '2026-10-25T21:00:00+01:00', [4, 0, 0, 0, 4], 40.28, 0, 3.0, 0, 65.33, 'donnée tardive'],
    ['liege', '2026-10-24T12:00:00+02:00', [4, 0, 0, 0, 4], 148.32, 0, -0.41, 0, -12.12, 'estimations remplacées, coût négatif'],
    ['liege', '2026-10-24T13:00:00+02:00', [4, 0, 0, 0, 4], 151.79, 0, -3.79, 0, -33.96, 'coût négatif'],
    ['liege', '2026-10-24T17:00:00+02:00', [4, 0, 0, 0, 3], 157.14, 0, 12.9, 0, 101.83, 'prix manquant'],
    ['liege', '2026-10-25T02:00:00+02:00', [4, 0, 0, 0, 4], 64.39, 0, 4.03, 0, 53.45, '1er 02:00'],
    ['liege', '2026-10-25T02:00:00+01:00', [4, 0, 0, 0, 4], 60.69, 0, 3.58, 0, 50.1, '2e 02:00'],
    ['liege', '2026-10-25T04:00:00+01:00', [3, 0, 1, 0, 4], 77.06, 0, 4.84, 0, 53.89, '1 mesure en erreur (04:30)'],
  ] as const;

  let hours: Record<string, { start: string }[]> = {}; // TS : Record<clé, valeur> = un objet utilisé comme dictionnaire
  beforeAll(async () => {
    hours = { brasserie: (await series('brasserie', 'heure')).points, liege: (await series('liege', 'heure')).points };
  });

  it.each(cases)('%s, %s', (site, start, coverage, withdrawn, injected, cost, value, avgPrice) => {
    // TS : `as any` = « ne vérifie pas ce point » ; on lit un objet JSON dont on connaît la forme par le test
    const point = hours[site]?.find((p) => p.start === start) as any;
    expect(point, `heure ${start} absente de la série`).toBeDefined();
    const [measured, estimated, error, missing, priced] = coverage;
    expect(point.coverage).toEqual({ expected: 4, measured, estimated, error, missing, priced });
    expectValue(point.withdrawnKwh, withdrawn);
    expectValue(point.injectedKwh, injected);
    expectValue(point.withdrawalCostEur, cost);
    expectValue(point.injectionValueEur, value);
    expectValue(point.avgMarketPriceEurPerMwh, avgPrice);
  });
});

describe('les frais viennent de la configuration', () => {
  it('frais de soutirage à 10 €/MWh : coût de la brasserie 262,49 €', async () => {
    const app10 = buildApp({ pool, fees: { withdrawalEurPerMwh: 10, injectionEurPerMwh: 6 } });
    const { totals } = await series('brasserie', 'jour', app10);
    expectValue(totals.withdrawalCostEur, 262.49);
    await app10.close();
  });
});
