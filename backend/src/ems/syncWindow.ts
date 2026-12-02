// LA décision de la synchro : pour un compteur, quelle fenêtre recharger, et pourquoi.
// Fonction PURE (ni base ni réseau) : testable, et modifiable en direct.
//
// Principe : ne demander à l'EMS que ce qui peut avoir changé, car le quota est petit
// (60 appels par démarrage de l'EMS, tous compteurs confondus).

const MINUTE_MS = 60_000;

// Révisions des points non définitifs (estimés, en erreur) : 10 min, 30 min puis 2 h après la
// dernière synchro, puis on abandonne (ils restent affichés comme estimés ou en erreur).
export const REVISION_DELAYS_MS = [10 * MINUTE_MS, 30 * MINUTE_MS, 120 * MINUTE_MS];

// On ne cherche des points non définitifs que dans les derniers jours : un vieux point resté
// « estimé » pour toujours ne doit pas faire recharger des semaines de données.
export const REVISION_LOOKBACK_MS = 3 * 24 * 60 * MINUTE_MS;

export function chooseWindow(input: {
  availableFromMs: number; // 1re mesure disponible chez l'EMS (first_ts converti)
  availableUntilMs: number; // fin des mesures disponibles, exclue (last_ts converti + un pas)
  syncedUntilMs: number | null; // le marque-page ; null = jamais synchronisé
  oldestPendingMs: number | null; // plus ancien point non définitif en base, s'il y en a
  revisionAttempts: number;
  nextRevisionAtMs: number | null;
  nowMs: number;
}) {
  const { availableFromMs, availableUntilMs, syncedUntilMs, oldestPendingMs } = input;

  // 1. Première synchro : tout ce qui est disponible.
  if (syncedUntilMs === null) {
    return { reason: 'initial', fromMs: availableFromMs, toMs: availableUntilMs };
  }

  // 2. Nouvelles données (last_ts a avancé) : depuis le marque-page, ou plus tôt s'il reste des
  //    points non définitifs, pour les récupérer dans le même passage.
  if (availableUntilMs > syncedUntilMs) {
    const fromMs = oldestPendingMs === null ? syncedUntilMs : Math.min(syncedUntilMs, oldestPendingMs);
    return { reason: 'new_data', fromMs, toMs: availableUntilMs };
  }

  // 3. Révision des points non définitifs : seulement à l'heure prévue, et un nombre limité de fois.
  const revisionDue = input.nextRevisionAtMs === null || input.nowMs >= input.nextRevisionAtMs;
  if (oldestPendingMs !== null && input.revisionAttempts < REVISION_DELAYS_MS.length && revisionDue) {
    return { reason: 'revision', fromMs: oldestPendingMs, toMs: syncedUntilMs };
  }

  // 4. Rien à faire : aucun appel, le quota est préservé. C'est aussi le cas juste après un
  //    redémarrage de l'EMS, quand last_ts recule : le marque-page, lui, ne recule jamais.
  return null;
}

// Après un passage réussi : combien de révisions déjà faites, et quand faire la prochaine.
// De nouvelles données relancent le cycle de révisions ; une révision le fait avancer.
export function nextRevision(reason: string, revisionAttempts: number, nowMs: number) {
  const attempts = reason === 'revision' ? revisionAttempts + 1 : 0;
  const delay = REVISION_DELAYS_MS[attempts];
  return { revisionAttempts: attempts, nextRevisionAtMs: delay === undefined ? null : nowMs + delay };
}
