// Les appels à l'API du backend. Le front ne calcule rien : il affiche ce que l'API renvoie.

// TS : ces `type` décrivent la forme du JSON renvoyé par l'API. C'est un double des réponses du
// backend (backend/src/routes.ts) : avec plus de temps, on le partagerait dans un dossier commun.
export type Organisation = { id: string; name: string };

export type Site = {
  id: string;
  name: string;
  timezone: string;
  dataRange: { from: string; to: string } | null; // jours couverts par des mesures
};

export type Coverage = {
  expected: number; // quarts d'heure dans la période
  measured: number;
  estimated: number;
  error: number;
  missing: number; // aucune mesure reçue
  priced: number; // quarts d'heure avec un prix de marché
};

// Un seau (une heure ou un jour) ; null = « pas de données », jamais 0.
export type SeriesPoint = {
  start: string; // heure du site avec son décalage, ex. "2026-10-25T02:00:00+01:00"
  end: string;
  withdrawnKwh: number | null;
  injectedKwh: number | null;
  withdrawalCostEur: number | null;
  injectionValueEur: number | null;
  avgMarketPriceEurPerMwh: number | null;
  coverage: Coverage;
};

export type SeriesResponse = {
  organisation: Organisation;
  site: { id: string; name: string; timezone: string };
  period: { from: string; to: string; start: string; end: string };
  granularity: string;
  fees: { withdrawalEurPerMwh: number; injectionEurPerMwh: number };
  totals: SeriesPoint;
  points: SeriesPoint[];
  dataStatus: { lastSyncAt: string | null; syncedUntil: string | null; provisional: boolean };
};

export type SeriesRequest = {
  org: string;
  site: string;
  from: string; // 'AAAA-MM-JJ'
  to: string;
  granularity: 'heure' | 'jour';
};

// TS : `signal?: AbortSignal` = paramètre facultatif (le `?`). Le signal permet d'annuler la requête.
async function getJson(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    // L'API répond { error, message, details } : on remonte son message, plus clair qu'un code.
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message ?? `erreur ${response.status}`);
  }
  return response.json();
}

// TS : `: Promise<Organisation[]>` = ce que la fonction renvoie (une promesse de liste d'organisations).
export function fetchOrganisations(): Promise<Organisation[]> {
  return getJson('/api/organisations');
}

export function fetchSites(orgId: string): Promise<Site[]> {
  return getJson(`/api/organisations/${encodeURIComponent(orgId)}/sites`);
}

export function fetchSeries(request: SeriesRequest, signal: AbortSignal): Promise<SeriesResponse> {
  const query = new URLSearchParams({ from: request.from, to: request.to, granularity: request.granularity });
  const url = `/api/organisations/${encodeURIComponent(request.org)}/sites/${encodeURIComponent(request.site)}/series?${query}`;
  return getJson(url, signal);
}
