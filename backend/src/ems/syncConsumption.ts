// Un passage de synchro pour tous les compteurs. Appelé toutes les 30 s par cli/sync-consumption.ts.
//
// Pour chaque compteur :
//   1. lire ce que l'EMS a de disponible (/v1/meters, gratuit) ;
//   2. décider quoi recharger (chooseWindow, la seule fonction qui décide) ;
//   3. vérifier qu'il reste assez de quota ;
//   4. télécharger, puis écrire mesures et marque-page dans UNE transaction.
import pg from 'pg';
import { recordAnomaly } from '../anomalies.ts';
import { withTransaction } from '../db.ts';
import { candidates } from '../domain/time.ts';
import { createEmsClient, QuotaExhaustedError } from './emsClient.ts';
import { getSyncState, oldestPendingMs, saveSyncError, saveSyncSuccess, upsertMeter, upsertReading } from './syncRepository.ts';
import { chooseWindow, nextRevision, REVISION_LOOKBACK_MS } from './syncWindow.ts';

// On ne descend jamais sous cette réserve d'appels : il en reste toujours pour une démo ou une
// reprise, même après une mauvaise surprise.
const QUOTA_RESERVE = 10;
const POINTS_PER_PAGE = 47; // 48 par page, moins le point de chevauchement

// TS : `ReturnType<typeof createEmsClient>` = « le type de ce que renvoie createEmsClient ».
type EmsClient = ReturnType<typeof createEmsClient>;

export async function syncOnce(pool: pg.Pool, ems: EmsClient, log = console.log) {
  const nowMs = Date.now();
  const { data: meters, quota } = await ems.listMeters(); // gratuit
  let quotaRemaining = quota.remaining;

  for (const meter of meters) {
    await upsertMeter(pool, meter);

    // first_ts et last_ts sont des heures de l'horloge du boîtier : on prend l'instant le plus
    // tôt pour le début, le plus tard pour la fin, plus un pas (car `to` est exclu).
    const availableFromMs = candidates(meter.first_ts, meter.clock_timezone)[0];
    const lastMs = candidates(meter.last_ts, meter.clock_timezone).at(-1);
    if (availableFromMs === undefined || lastMs === undefined) {
      throw new Error(`${meter.id} : first_ts ou last_ts n'existe pas dans le fuseau ${meter.clock_timezone}`);
    }
    const availableUntilMs = lastMs + meter.interval_minutes * 60_000;

    const state = await getSyncState(pool, meter.id);
    const window = chooseWindow({
      availableFromMs,
      availableUntilMs,
      syncedUntilMs: state.syncedUntilMs,
      oldestPendingMs: await oldestPendingMs(pool, meter.id, availableUntilMs - REVISION_LOOKBACK_MS),
      revisionAttempts: state.revisionAttempts,
      nextRevisionAtMs: state.nextRevisionAtMs,
      nowMs,
    });
    if (window === null) continue; // rien à faire

    const points = (window.toMs - window.fromMs) / (meter.interval_minutes * 60_000);
    const pagesNeeded = Math.max(1, Math.ceil(points / POINTS_PER_PAGE));
    if (quotaRemaining - pagesNeeded < QUOTA_RESERVE) {
      log(`${meter.id} · ${window.reason} reporté : ${pagesNeeded} appel(s) nécessaires, quota restant ${quotaRemaining}`);
      await recordAnomaly(pool, {
        source: 'ems_sync', kind: 'quota_reserve', severity: 'warning', subject: meter.id, ts: null,
        details: { reason: window.reason, pagesNeeded, quotaRemaining },
      });
      continue;
    }

    try {
      const result = await ems.fetchReadings(meter, window.fromMs, window.toMs);
      quotaRemaining = result.quotaRemaining ?? quotaRemaining - result.calls;

      let written = 0;
      await withTransaction(pool, async (client) => {
        for (const reading of result.readings) {
          if (await upsertReading(client, meter.id, reading)) written++;
        }
        for (const rejected of result.rejected) {
          await recordAnomaly(client, {
            source: 'ems_sync', kind: rejected.kind, severity: 'warning', subject: meter.id, ts: null,
            details: { localTime: rejected.localIso },
          });
        }
        await saveSyncSuccess(client, meter.id, {
          syncedUntilMs: window.toMs,
          ...nextRevision(window.reason, state.revisionAttempts, nowMs),
          quotaRemaining,
        });
      });

      log(
        `${meter.id} · ${window.reason} · ${new Date(window.fromMs).toISOString()} → ${new Date(window.toMs).toISOString()} · ` +
          `${result.readings.length} mesures reçues, ${written} écrites · ${result.calls} appel(s) · quota restant ${quotaRemaining}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await saveSyncError(pool, meter.id, message);
      await recordAnomaly(pool, {
        source: 'ems_sync', kind: error instanceof QuotaExhaustedError ? 'rate_limited' : 'fetch_failed',
        severity: 'error', subject: meter.id, ts: null, details: { message },
      });
      log(`${meter.id} · échec : ${message}`);
      // Quota épuisé : on arrête tout pour ce passage, sans réessayer. /v1/meters (gratuit) dira
      // au prochain passage si le quota est revenu (redémarrage de l'EMS).
      if (error instanceof QuotaExhaustedError) return;
    }
  }
}
