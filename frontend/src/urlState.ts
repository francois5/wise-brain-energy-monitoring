// Les filtres vivent dans l'URL (?org=…&site=…&from=…&to=…&g=heure&tab=finance) :
// on peut partager un lien, ou recharger la page sans rien perdre.

export type Filters = {
  org: string;
  site: string;
  from: string;
  to: string;
  granularity: 'heure' | 'jour';
  tab: 'energie' | 'finance';
};

export function readFiltersFromUrl(): Filters {
  const params = new URLSearchParams(window.location.search);
  return {
    org: params.get('org') ?? '',
    site: params.get('site') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    granularity: params.get('g') === 'heure' ? 'heure' : 'jour',
    tab: params.get('tab') === 'finance' ? 'finance' : 'energie',
  };
}

// replaceState : met à jour l'URL sans recharger la page ni empiler l'historique.
export function writeFiltersToUrl(filters: Filters) {
  const params = new URLSearchParams({
    org: filters.org,
    site: filters.site,
    from: filters.from,
    to: filters.to,
    g: filters.granularity,
    tab: filters.tab,
  });
  window.history.replaceState(null, '', `?${params}`);
}
