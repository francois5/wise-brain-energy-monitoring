// Client de l'API du faux EMS (voir faux_ems/API.md).
// Rôle : appeler l'API, vérifier ses réponses, recoller les pages et convertir les heures du
// boîtier en instants. Il n'écrit rien en base et ne décide pas QUOI recharger (voir syncWindow.ts).

import { z } from 'zod';
import { sequenceToUtc } from '../domain/time.ts';

const PAGE_LIMIT = 48; // maximum accepté par l'EMS (au-delà, il ramène silencieusement à 48)
const TIMEOUT_MS = 10_000;

// Les réponses de l'EMS sont vérifiées à la réception : une donnée inattendue arrête la
// synchro au lieu d'entrer en base.
const meterSchema = z.object({
  id: z.string(),
  organisation: z.object({ id: z.string(), name: z.string() }),
  site: z.object({ id: z.string(), name: z.string(), timezone: z.string() }),
  clock_timezone: z.string(), // fuseau de l'HORLOGE du boîtier (Londres, UTC…), pas celui du site
  interval_minutes: z.number().int().positive(),
  first_ts: z.string(), // heures murales de l'horloge du boîtier, sans décalage
  last_ts: z.string(),
});

const metersResponseSchema = z.object({
  data: z.array(meterSchema),
  quota: z.object({ remaining: z.number() }), // /v1/meters est gratuit et donne le quota restant
});

const readingSchema = z.object({
  ts: z.string(),
  power_w: z.number().int().nullable(), // null quand quality = 'error'
  quality: z.enum(['measured', 'estimated', 'error']),
});

const readingsPageSchema = z.object({
  data: z.array(readingSchema),
  next_cursor: z.string().nullable(),
});

// TS : `z.infer<typeof meterSchema>` = « le type décrit par ce schéma zod ». On décrit la forme
// une seule fois (le schéma), TypeScript en déduit le type. Attention : ici `typeof` veut dire
// « le type de cette variable », pas le `typeof` de JavaScript qui renvoie 'string', 'number'…
export type EmsMeter = z.infer<typeof meterSchema>;
type RawReading = z.infer<typeof readingSchema>;

// Levée sur une réponse 429 : le quota est épuisé, il ne faut surtout pas réessayer en boucle.
export class QuotaExhaustedError extends Error {}

// `fetchFn` : par défaut le fetch de Node ; les tests en passent un faux, qui rejoue des pages.
export function createEmsClient(baseUrl: string, token: string, fetchFn = fetch) {
  async function get(path: string) {
    const response = await fetchFn(baseUrl + path, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.status === 429) throw new QuotaExhaustedError('quota EMS épuisé (429)');
    if (!response.ok) throw new Error(`EMS : réponse ${response.status} pour ${path}`);

    // Attention : Number(null) vaut 0. Un en-tête absent doit rester « inconnu », pas « 0 ».
    const quotaHeader = response.headers.get('x-quota-remaining');
    return { body: await response.json(), quotaRemaining: quotaHeader === null ? null : Number(quotaHeader) };
  }

  // La liste des compteurs (gratuit) : référentiel, données disponibles et quota restant.
  async function listMeters() {
    const { body } = await get('/v1/meters');
    return metersResponseSchema.parse(body);
  }

  // Les mesures d'un compteur entre fromMs (inclus) et toMs (exclu), converties en instants.
  async function fetchReadings(meter: EmsMeter, fromMs: number, toMs: number) {
    const raw: RawReading[] = []; // TS : un tableau de mesures brutes
    let cursor = null;
    let calls = 0;
    let quotaRemaining = null;

    // Suivre le curseur jusqu'à la dernière page (next_cursor = null).
    do {
      const params = new URLSearchParams({
        from: new Date(fromMs).toISOString(), // l'EMS exige un fuseau : on envoie de l'UTC (« Z »)
        to: new Date(toMs).toISOString(),
        limit: String(PAGE_LIMIT),
      });
      if (cursor !== null) params.set('cursor', cursor);

      const page = await get(`/v1/meters/${encodeURIComponent(meter.id)}/readings?${params}`);
      calls++;
      quotaRemaining = page.quotaRemaining;
      const { data, next_cursor } = readingsPageSchema.parse(page.body);

      // Chevauchement : chaque page recommence par le dernier point de la précédente. On le
      // retire ICI, AVANT la conversion horaire : sinon, dans l'heure répétée de Londres, ce
      // doublon serait pris pour la 2e occurrence de la même heure.
      const overlaps = data[0] !== undefined && data[0].ts === raw.at(-1)?.ts;
      raw.push(...(overlaps ? data.slice(1) : data));
      cursor = next_cursor;
    } while (cursor !== null);

    // Heures de l'horloge du boîtier → instants, avec la règle de l'ordre. `fromMs - 1` : la
    // 1re mesure est au plus tôt à fromMs (utile si la fenêtre commence dans l'heure répétée).
    const { instants, anomalies } = sequenceToUtc(
      raw.map((reading) => reading.ts),
      meter.clock_timezone,
      fromMs - 1,
    );

    const readings = [];
    for (const [index, reading] of raw.entries()) {
      const ts = instants[index] ?? null;
      if (ts === null) continue; // ligne rejetée : elle figure dans `rejected`
      readings.push({ ts, powerW: reading.power_w, quality: reading.quality, sourceTs: reading.ts });
    }

    const rejected = anomalies.filter((anomaly) => anomaly.kind !== 'repeated_hour');
    return { readings, rejected, calls, quotaRemaining };
  }

  return { listMeters, fetchReadings };
}
