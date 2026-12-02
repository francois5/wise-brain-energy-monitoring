import { describe, expect, it } from 'vitest';
import { chooseWindow, nextRevision, REVISION_DELAYS_MS } from '../../src/ems/syncWindow.ts';

const t = (iso: string) => Date.parse(iso);
const MIN = 60_000;

// Situation de base : l'EMS a des données du 23/10 22:00Z au 25/10 23:00Z (exclu).
const base = {
  availableFromMs: t('2026-10-23T22:00:00Z'),
  availableUntilMs: t('2026-10-25T23:00:00Z'),
  syncedUntilMs: null,
  oldestPendingMs: null,
  revisionAttempts: 0,
  nextRevisionAtMs: null,
  nowMs: t('2026-12-02T12:00:00Z'),
};

describe('chooseWindow', () => {
  it('première synchro : tout ce qui est disponible', () => {
    expect(chooseWindow(base)).toEqual({
      reason: 'initial',
      fromMs: t('2026-10-23T22:00:00Z'),
      toMs: t('2026-10-25T23:00:00Z'),
    });
  });

  it('nouvelles données : depuis le marque-page', () => {
    const window = chooseWindow({ ...base, syncedUntilMs: t('2026-10-25T18:00:00Z') });
    expect(window).toEqual({ reason: 'new_data', fromMs: t('2026-10-25T18:00:00Z'), toMs: t('2026-10-25T23:00:00Z') });
  });

  it('nouvelles données avec des points non définitifs plus anciens : on repart de ceux-ci', () => {
    const window = chooseWindow({
      ...base,
      syncedUntilMs: t('2026-10-25T18:00:00Z'),
      oldestPendingMs: t('2026-10-24T16:00:00Z'), // estimation provisoire du samedi
    });
    expect(window?.fromMs).toBe(t('2026-10-24T16:00:00Z'));
  });

  it('à jour, rien de provisoire : aucun appel', () => {
    expect(chooseWindow({ ...base, syncedUntilMs: base.availableUntilMs })).toBeNull();
  });

  it('à jour, des points non définitifs, révision due : on révise jusqu’au marque-page', () => {
    const window = chooseWindow({
      ...base,
      syncedUntilMs: base.availableUntilMs,
      oldestPendingMs: t('2026-10-25T14:00:00Z'),
      nextRevisionAtMs: base.nowMs - MIN,
    });
    expect(window).toEqual({ reason: 'revision', fromMs: t('2026-10-25T14:00:00Z'), toMs: base.availableUntilMs });
  });

  it('révision pas encore due : on attend', () => {
    const window = chooseWindow({
      ...base,
      syncedUntilMs: base.availableUntilMs,
      oldestPendingMs: t('2026-10-25T14:00:00Z'),
      nextRevisionAtMs: base.nowMs + MIN,
    });
    expect(window).toBeNull();
  });

  it('révisions épuisées : on abandonne (les points restent estimés ou en erreur)', () => {
    const window = chooseWindow({
      ...base,
      syncedUntilMs: base.availableUntilMs,
      oldestPendingMs: t('2026-10-25T14:00:00Z'),
      revisionAttempts: REVISION_DELAYS_MS.length,
    });
    expect(window).toBeNull();
  });

  it('l’EMS a redémarré et last_ts a reculé : on ne recharge pas, le marque-page ne recule pas', () => {
    const window = chooseWindow({
      ...base,
      availableUntilMs: t('2026-10-25T18:00:00Z'), // vue provisoire après redémarrage
      syncedUntilMs: t('2026-10-25T23:00:00Z'),
    });
    expect(window).toBeNull();
  });
});

describe('nextRevision', () => {
  const now = base.nowMs;

  it('après une 1re synchro ou de nouvelles données : cycle relancé, révision dans 10 min', () => {
    expect(nextRevision('new_data', 2, now)).toEqual({ revisionAttempts: 0, nextRevisionAtMs: now + 10 * MIN });
  });

  it('après les révisions : +30 min, puis +2 h, puis plus rien', () => {
    expect(nextRevision('revision', 0, now)).toEqual({ revisionAttempts: 1, nextRevisionAtMs: now + 30 * MIN });
    expect(nextRevision('revision', 1, now)).toEqual({ revisionAttempts: 2, nextRevisionAtMs: now + 120 * MIN });
    expect(nextRevision('revision', 2, now)).toEqual({ revisionAttempts: 3, nextRevisionAtMs: null });
  });
});
