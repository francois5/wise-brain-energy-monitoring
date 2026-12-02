// Test d'affichage de la page, rendue dans un faux navigateur (happy-dom) avec une fausse API :
// il vérifie le branchement complet (store → props → composants → événements → store).
import { createPinia } from 'pinia';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from 'vue';
import ConsumptionPage from '../../src/pages/ConsumptionPage.vue';

const SITES: Record<string, object[]> = {
  'org-brasserie': [{ id: 'site-production', name: 'Site de production', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
  'org-logistique': [{ id: 'site-liege', name: 'Plateforme Liège', timezone: 'Europe/Brussels', dataRange: { from: '2026-10-24', to: '2026-10-25' } }],
};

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
    const siteName = url.includes('site-liege') ? 'Plateforme Liège' : 'Site de production';
    return reply({
      site: { name: siteName },
      period: { start: '2026-10-24T00:00:00+02:00', end: '2026-10-26T00:00:00+01:00' },
      points: [{}, {}],
      totals: { withdrawnKwh: 1 },
      dataStatus: { provisional: false },
    });
  });
  return urls;
}

async function settle() {
  for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
});

describe('page « Suivi de consommation »', () => {
  it('affiche les filtres et la série ; choisir une autre organisation recharge la bonne série', async () => {
    const urls = fakeApi();
    const root = document.createElement('div');
    document.body.append(root);
    const app = createApp(ConsumptionPage).use(createPinia());
    app.mount(root);
    await settle();

    expect(root.textContent).toContain('Brasserie du Canal');
    expect(root.textContent).toContain('Site de production · 2026-10-24T00:00:00+02:00');

    // L'utilisateur choisit « Logistique Meuse » dans la liste des organisations.
    const organisationSelect = root.querySelector('select');
    if (!organisationSelect) throw new Error('liste des organisations absente');
    organisationSelect.value = 'org-logistique';
    organisationSelect.dispatchEvent(new Event('change'));
    await settle();

    expect(urls.at(-1)).toContain('/org-logistique/sites/site-liege/series');
    expect(root.textContent).toContain('Plateforme Liège ·');
    app.unmount();
  });
});
