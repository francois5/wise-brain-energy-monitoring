// Tests unitaires du store de la page (état global) : chargement du catalogue, filtres dans
// l'URL, jamais d'appel avec le site d'une autre organisation, annulation de la requête
// précédente, aucun appel en changeant d'onglet. L'API est remplacée par une fausse.
import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useConsumptionStore } from '../../src/stores/consumptionStore';

const ORGANISATIONS = [
  { id: 'org-brasserie', name: 'Brasserie du Canal' },
  { id: 'org-logistique', name: 'Logistique Meuse' },
];
const SITES: Record<string, object[]> = { // TS : Record<clé, valeur> = un objet utilisé comme dictionnaire
  'org-brasserie': [{ id: 'site-production', name: 'Site de production', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
  'org-logistique': [{ id: 'site-liege', name: 'Plateforme Liège', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
};

type SeriesCall = { url: string; signal: AbortSignal; respond: (body: object) => void };

// Fausse API : organisations et sites répondent tout de suite ; chaque appel de série reste en
// attente jusqu'à ce que le test le résolve (pour simuler une réponse lente).
function fakeApi() {
  const seriesCalls: SeriesCall[] = [];
  const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
  vi.stubGlobal('fetch', (url: string, init?: { signal?: AbortSignal }) => {
    if (url === '/api/organisations') return reply(ORGANISATIONS);
    const sites = /^\/api\/organisations\/([^/]+)\/sites$/.exec(url);
    if (sites) return reply(SITES[sites[1] ?? ''] ?? []);
    return new Promise((resolve, reject) => {
      const signal = init?.signal ?? new AbortController().signal;
      signal.addEventListener('abort', () => reject(new DOMException('annulée', 'AbortError')));
      seriesCalls.push({ url, signal, respond: (body) => resolve(new Response(JSON.stringify(body))) });
    });
  });
  return seriesCalls;
}

// Laisse passer les watchers de Vue et les promesses enchaînées.
async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

beforeEach(() => {
  setActivePinia(createPinia()); // un store neuf pour chaque test
  window.history.replaceState(null, '', '/');
});
afterEach(() => vi.unstubAllGlobals());

describe('store de la page : chargement et URL', () => {
  it('sans URL : 1re organisation, 1er site, jours couverts par les données, puis UN appel de série', async () => {
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    expect(store.filters).toMatchObject({ org: 'org-brasserie', site: 'site-production', from: '2026-10-24', to: '2026-10-25', granularity: 'jour' });
    expect(seriesCalls).toHaveLength(1);
    expect(seriesCalls[0]?.url).toContain('/org-brasserie/sites/site-production/series?from=2026-10-24&to=2026-10-25&granularity=jour');
    expect(window.location.search).toContain('org=org-brasserie');
  });

  it('les filtres lus dans l’URL sont repris (lien partagé, page rechargée)', async () => {
    window.history.replaceState(null, '', '/?org=org-logistique&site=site-liege&from=2026-10-24&to=2026-10-24&g=heure&tab=finance');
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    expect(store.filters).toEqual({ org: 'org-logistique', site: 'site-liege', from: '2026-10-24', to: '2026-10-24', granularity: 'heure', tab: 'finance' });
    expect(seriesCalls).toHaveLength(1);
    expect(seriesCalls[0]?.url).toContain('/org-logistique/sites/site-liege/series?from=2026-10-24&to=2026-10-24&granularity=heure');
  });

  it('URL incohérente (site d’une autre organisation) : jamais d’appel avec ce couple', async () => {
    window.history.replaceState(null, '', '/?org=org-brasserie&site=site-liege');
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    expect(store.filters.site).toBe('site-production');
    expect(seriesCalls.map((call) => call.url).some((url) => url.includes('org-brasserie/sites/site-liege'))).toBe(false);
  });
});

describe('store de la page : changements de filtres', () => {
  it('changer d’organisation : le site suit, sans appel avec un couple incohérent', async () => {
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    await store.selectOrganisation('org-logistique');
    await settle();

    expect(store.filters.site).toBe('site-liege');
    expect(seriesCalls.at(-1)?.url).toContain('/org-logistique/sites/site-liege/series');
    expect(seriesCalls.map((call) => call.url).some((url) => url.includes('org-logistique/sites/site-production'))).toBe(false);
  });

  it('changement rapide de granularité : la 1re requête est annulée, seule la 2e réponse s’affiche', async () => {
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    store.setGranularity('heure'); // avant que la 1re réponse n'arrive
    await settle();

    expect(seriesCalls).toHaveLength(2);
    expect(seriesCalls[0]?.signal.aborted).toBe(true);
    seriesCalls[1]?.respond({ granularity: 'heure' });
    await settle();

    expect(store.series?.granularity).toBe('heure');
    expect(store.seriesError).toBe(''); // l'annulation n'est pas une erreur
    expect(store.seriesLoading).toBe(false);
  });

  it('changer d’onglet ne fait aucun appel', async () => {
    const seriesCalls = fakeApi();
    const store = useConsumptionStore();
    await store.loadOrganisations();
    await settle();

    store.setTab('finance');
    await settle();

    expect(seriesCalls).toHaveLength(1);
    expect(window.location.search).toContain('tab=finance');
  });
});
