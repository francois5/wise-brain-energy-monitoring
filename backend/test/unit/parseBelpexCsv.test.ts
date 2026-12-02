import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseBelpexCsv } from '../../src/prices/parseBelpexCsv.ts';

const HEADER = 'Date;Heure;Prix (EUR/MWh)';
const csv = (...lines: string[]) => [HEADER, ...lines].join('\n') + '\n';
const utc = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString().slice(0, 16) + 'Z');

describe('parseBelpexCsv : format', () => {
  it('lit date et heure de Bruxelles, et le prix à virgule sans passer par un nombre à virgule flottante', () => {
    const { prices } = parseBelpexCsv(csv('24/10/2026;00:00;79,62', '24/10/2026;00:15;-37,38'));

    expect(prices.map((p) => [utc(p.ts), p.priceEurMwh])).toEqual([
      ['2026-10-23T22:00Z', '79.62'], // minuit à Bruxelles en heure d'été = 22:00 UTC la veille
      ['2026-10-23T22:15Z', '-37.38'],
    ]);
  });

  it('accepte les fins de ligne Windows', () => {
    const { prices } = parseBelpexCsv(`${HEADER}\r\n24/10/2026;00:00;79,62\r\n`);
    expect(prices).toHaveLength(1);
  });

  it('refuse un en-tête inattendu', () => {
    expect(() => parseBelpexCsv('Date;Heure;Prix\n24/10/2026;00:00;79,62\n')).toThrow('En-tête inattendu');
  });

  it('refuse une ligne mal formée, en donnant son numéro', () => {
    expect(() => parseBelpexCsv(csv('24/10/2026;00:00;79,62', '24/10/2026;00:15;79.62'))).toThrow('Ligne 3');
    expect(() => parseBelpexCsv(csv('24/10/2026;00:10;79,62'))).toThrow('Ligne 2'); // pas un quart d'heure
  });
});

describe('parseBelpexCsv : pièges du fichier', () => {
  it('heure répétée : les deux 02:00 deviennent deux instants distincts, signalés pour information', () => {
    const lines = ['01:45', '02:00', '02:15', '02:30', '02:45', '02:00', '02:15', '02:30', '02:45', '03:00'].map(
      (hm, i) => `25/10/2026;${hm};${50 + i},00`,
    );
    const { prices, report, anomalies } = parseBelpexCsv(csv(...lines));

    expect(prices).toHaveLength(10);
    expect(utc(prices[1]?.ts ?? null)).toBe('2026-10-25T00:00Z'); // 1er 02:00, heure d'été
    expect(utc(prices[5]?.ts ?? null)).toBe('2026-10-25T01:00Z'); // 2e 02:00, heure d'hiver
    expect(report.repeatedHoursResolved).toBe(8);
    expect(anomalies.filter((a) => a.kind === 'repeated_hour' && a.severity === 'info')).toHaveLength(8);
  });

  it('doublon exact (même heure, même prix) : gardé une fois, signalé', () => {
    const { prices, report, anomalies } = parseBelpexCsv(
      csv('25/10/2026;10:15;70,00', '25/10/2026;10:30;71,00', '25/10/2026;10:30;71,00', '25/10/2026;10:45;72,00'),
    );

    expect(prices.map((p) => p.priceEurMwh)).toEqual(['70.00', '71.00', '72.00']);
    expect(report.duplicatesIgnored).toBe(1);
    expect(anomalies).toContainEqual({
      kind: 'duplicate_row',
      severity: 'warning',
      ts: Date.parse('2026-10-25T09:30:00Z'),
      details: { lines: [3, 4], localTime: '2026-10-25T10:30:00', price: '71.00' },
    });
  });

  it('doublon conflictuel (même heure, prix différents) : on refuse d’importer', () => {
    expect(() => parseBelpexCsv(csv('25/10/2026;10:30;71,00', '25/10/2026;10:30;99,00'))).toThrow(
      'deux prix différents',
    );
  });

  it('retour en arrière dans le temps : on refuse d’importer', () => {
    expect(() => parseBelpexCsv(csv('25/10/2026;10:30;71,00', '25/10/2026;10:15;70,00'))).toThrow('Ligne 3');
  });

  it('trou dans la grille : le quart d’heure manquant est signalé, pas inventé', () => {
    const { prices, report, anomalies } = parseBelpexCsv(
      csv('24/10/2026;17:00;80,00', '24/10/2026;17:30;82,00'),
    );

    expect(prices).toHaveLength(2);
    expect(report.missingQuarterHours).toEqual(['2026-10-24T15:15:00.000Z']); // 17:15 à Bruxelles
    expect(anomalies).toContainEqual({
      kind: 'missing_price',
      severity: 'warning',
      ts: Date.parse('2026-10-24T15:15:00Z'),
      details: {},
    });
  });
});

describe('parseBelpexCsv : le vrai fichier du case', () => {
  const file = path.join(import.meta.dirname, '../../../donnees/belpex_day_ahead_BE.csv');
  const { prices, report } = parseBelpexCsv(readFileSync(file, 'utf8'));

  it('196 lignes lues, 195 prix gardés, 1 doublon, 1 trou, 8 heures répétées levées', () => {
    expect(report).toEqual({
      rowsRead: 196,
      pricesKept: 195,
      duplicatesIgnored: 1,
      repeatedHoursResolved: 8,
      missingQuarterHours: ['2026-10-24T15:15:00.000Z'], // samedi 24/10 17:15 à Bruxelles
    });
  });

  it('couvre du samedi 24/10 00:00 au dimanche 25/10 23:45, heure de Bruxelles', () => {
    expect(utc(prices[0]?.ts ?? null)).toBe('2026-10-23T22:00Z');
    expect(utc(prices.at(-1)?.ts ?? null)).toBe('2026-10-25T22:45Z');
  });

  it('9 prix négatifs, le plus bas à -37,38 €/MWh', () => {
    const negatives = prices.filter((p) => p.priceEurMwh.startsWith('-'));
    expect(negatives).toHaveLength(9);
    expect(Math.min(...prices.map((p) => Number(p.priceEurMwh)))).toBe(-37.38);
  });
});
