// Tests unitaires du formatage de l'écran (format.ts).
import { describe, expect, it } from 'vitest';
import {
  formatBucketLabels,
  formatCoverage,
  formatCoverageShort,
  formatEur,
  formatKwh,
  formatNumber,
  isComplete,
} from '../../src/format';

// Intl met une espace fine insécable (U+202F) entre les milliers et une espace insécable
// (U+00A0) avant l'unité : on les remplace par des espaces normales pour des attentes lisibles.
const plain = (text: string) => text.replace(/[  ]/g, ' ');

describe('nombres', () => {
  it('2 décimales, virgule, milliers séparés, unité', () => {
    expect(plain(formatKwh(2908.388))).toBe('2 908,39 kWh');
    expect(plain(formatEur(259.6036903825))).toBe('259,60 €');
  });

  it('les montants à mi-chemin sont arrondis juste (le piège de toFixed)', () => {
    expect((-33.955).toFixed(2)).toBe('-33.95'); // ce qu'il ne faut PAS utiliser
    expect(formatNumber(-33.955)).toBe('-33,96');
    expect(formatNumber(44.415)).toBe('44,42');
    expect(formatNumber(53.445)).toBe('53,45');
  });

  it('les négatifs gardent leur signe ; un quasi-zéro négatif ne s’affiche pas « -0,00 »', () => {
    expect(plain(formatEur(-2.894992))).toBe('-2,89 €');
    expect(formatNumber(-0.001)).toBe('0,00');
  });

  it('null s’affiche « — » (pas de données), jamais « 0 »', () => {
    expect(formatKwh(null)).toBe('—');
    expect(formatNumber(0)).toBe('0,00'); // un vrai zéro reste un zéro
  });
});

describe('libellés des seaux', () => {
  it('jour : « sam. 24/10 », « dim. 25/10 »', () => {
    expect(formatBucketLabels(['2026-10-24T00:00:00+02:00', '2026-10-25T00:00:00+02:00'], 'jour')).toEqual([
      'sam. 24/10',
      'dim. 25/10',
    ]);
  });

  it('heure : les deux 02:00 du 25/10 sont distingués par leur décalage', () => {
    const starts = [
      '2026-10-25T01:00:00+02:00',
      '2026-10-25T02:00:00+02:00',
      '2026-10-25T02:00:00+01:00',
      '2026-10-25T03:00:00+01:00',
    ];
    expect(formatBucketLabels(starts, 'heure')).toEqual([
      'dim. 25/10 01:00',
      'dim. 25/10 02:00 (UTC+2)',
      'dim. 25/10 02:00 (UTC+1)',
      'dim. 25/10 03:00',
    ]);
  });
});

describe('complétude', () => {
  const brasserie = { expected: 196, measured: 186, estimated: 4, error: 2, missing: 4, priced: 195 };

  it('phrase complète pour le bandeau', () => {
    expect(formatCoverage(brasserie)).toBe(
      "196 quarts d'heure : 186 mesurés · 4 estimés · 2 en erreur · 4 sans donnée · 1 sans prix (non valorisés)",
    );
  });

  it('version courte pour le tableau', () => {
    expect(formatCoverageShort({ expected: 4, measured: 2, estimated: 0, error: 2, missing: 0, priced: 4 })).toBe('2/4 · 2 en erreur');
    expect(formatCoverageShort({ expected: 4, measured: 4, estimated: 0, error: 0, missing: 0, priced: 4 })).toBe('4/4');
  });

  it('complet = tout mesuré et tout valorisé', () => {
    expect(isComplete(brasserie)).toBe(false);
    expect(isComplete({ expected: 4, measured: 4, estimated: 0, error: 0, missing: 0, priced: 4 })).toBe(true);
  });
});
