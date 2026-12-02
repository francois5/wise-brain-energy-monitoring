// Test d'affichage de la page, rendue dans un faux navigateur (happy-dom) avec une fausse API :
// il vérifie le branchement complet (store → props → composants → événements → store) et ce
// que l'utilisateur lit à l'écran.
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import ConsumptionPage from '../../src/pages/ConsumptionPage.vue';

const SITES: Record<string, object[]> = { // TS : Record<clé, valeur> = un objet utilisé comme dictionnaire
  'org-brasserie': [{ id: 'site-production', name: 'Site de production', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
  'org-logistique': [{ id: 'site-liege', name: 'Plateforme Liège', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
};

const coverage = (measured: number, expected: number, extra = {}) => ({ expected, measured, estimated: 0, error: 0, missing: 0, priced: expected, ...extra });

// Une réponse de série réaliste (les totaux de la brasserie), avec un nom de site qui dépend de l'URL.
function seriesBody(url: string) {
  const liege = url.includes('site-liege');
  return {
    organisation: { id: 'org', name: 'org' },
    site: { id: 'site', name: liege ? 'Plateforme Liège' : 'Site de production', timezone: 'Europe/Brussels' },
    period: { from: '2026-10-24', to: '2026-10-25', start: '2026-10-24T00:00:00+02:00', end: '2026-10-26T00:00:00+01:00' },
    granularity: 'jour',
    fees: { withdrawalEurPerMwh: 9, injectionEurPerMwh: 6 },
    totals: {
      start: '2026-10-24T00:00:00+02:00', end: '2026-10-26T00:00:00+01:00',
      withdrawnKwh: liege ? 6229.71 : 2908.388, injectedKwh: liege ? 0 : 215.533,
      withdrawalCostEur: 259.6036, injectionValueEur: -2.894992, avgMarketPriceEurPerMwh: 66.1752,
      coverage: coverage(186, 196, { estimated: 4, error: 2, missing: 4, priced: 195 }),
    },
    points: [
      { start: '2026-10-24T00:00:00+02:00', end: '2026-10-25T00:00:00+02:00', withdrawnKwh: 1218.66, injectedKwh: 215.53, withdrawalCostEur: 122.69, injectionValueEur: -2.89, avgMarketPriceEurPerMwh: 70.24, coverage: coverage(94, 96, { error: 2, priced: 95 }) },
      { start: '2026-10-25T00:00:00+02:00', end: '2026-10-26T00:00:00+01:00', withdrawnKwh: 1689.73, injectedKwh: 0, withdrawalCostEur: 136.91, injectionValueEur: 0, avgMarketPriceEurPerMwh: 62.32, coverage: coverage(92, 100, { estimated: 4, missing: 4 }) },
    ],
    dataStatus: { lastSyncAt: '2026-12-02T17:33:46Z', syncedUntil: '2026-10-25T23:00:00Z', provisional: false },
  };
}

function fakeApi() {
  const urls: string[] = [];
  const reply = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body)));
  vi.stubGlobal('fetch', (url: string) => {
    urls.push(url);
    if (url === '/api/organisations') {
      return reply([{ id: 'org-brasserie', name: 'Brasserie du Canal' }, { id: 'org-logistique', name: 'Logistique Meuse' }]);
    }
    const sites = /^\/api\/organisations\/([^/]+)\/sites$/.exec(url);
    if (sites) return reply(SITES[sites[1] ?? ''] ?? []);
    return reply(seriesBody(url));
  });
  return urls;
}

async function settle() {
  for (let i = 0; i < 8; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

// Le texte de la page, avec des espaces normales (Intl utilise des espaces insécables).
const textOf = (element: Element) => (element.textContent ?? '').replace(/[  ]/g, ' ');

function mountPage() {
  const root = document.createElement('div');
  document.body.append(root);
  const app = createApp(ConsumptionPage).use(createPinia());
  app.mount(root);
  return { root, app };
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

describe('page « Suivi de consommation »', () => {
  it('affiche les chiffres clés, la complétude, l’état des données et le tableau', async () => {
    fakeApi();
    const { root, app } = mountPage();
    await settle();

    const text = textOf(root);
    expect(text).toContain('Brasserie du Canal');
    expect(text).toContain('2 908,39 kWh');
    expect(text).toContain('259,60 €');
    expect(text).toContain('-2,89 €');
    expect(text).toContain('66,18 €/MWh');
    expect(text).toContain("Données incomplètes · 196 quarts d'heure : 186 mesurés · 4 estimés · 2 en erreur · 4 sans donnée · 1 sans prix");
    expect(text).toContain('Données à jour');
    expect(text).toContain('sam. 24/10');
    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('Énergie');
    app.unmount();
  });

  it('choisir une autre organisation recharge la série du bon site', async () => {
    const urls = fakeApi();
    const { root, app } = mountPage();
    await settle();

    const organisationSelect = root.querySelector('select');
    if (!organisationSelect) throw new Error('liste des organisations absente');
    organisationSelect.value = 'org-logistique';
    organisationSelect.dispatchEvent(new Event('change'));
    await settle();

    expect(urls.at(-1)).toContain('/org-logistique/sites/site-liege/series');
    expect(textOf(root)).toContain('6 229,71 kWh');
    app.unmount();
  });

  it('cliquer sur l’onglet Finance change l’onglet sans nouvel appel', async () => {
    const urls = fakeApi();
    const { root, app } = mountPage();
    await settle();
    const callsBefore = urls.length;

    const financeTab = [...root.querySelectorAll('[role="tab"]')].find((tab) => tab.textContent?.includes('Finance'));
    if (!(financeTab instanceof HTMLElement)) throw new Error('onglet Finance absent');
    financeTab.click();
    await settle();

    expect(root.querySelector('[role="tab"][aria-selected="true"]')?.textContent?.trim()).toBe('Finance');
    expect(urls.length).toBe(callsBefore);
    app.unmount();
  });
});
