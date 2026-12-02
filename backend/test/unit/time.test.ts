import { describe, expect, it } from 'vitest';
import { candidates, offsetMinutes, sequenceToUtc, toLocalIso } from '../../src/domain/time.ts';

// Écrit un instant (ms) en texte UTC lisible, pour des attentes faciles à relire.
const utc = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString().slice(0, 16) + 'Z');

describe('offsetMinutes', () => {
  it('Bruxelles : +120 en heure d’été, +60 en heure d’hiver', () => {
    expect(offsetMinutes(Date.parse('2026-10-24T12:00:00Z'), 'Europe/Brussels')).toBe(120);
    expect(offsetMinutes(Date.parse('2026-10-26T12:00:00Z'), 'Europe/Brussels')).toBe(60);
  });
});

describe('candidates', () => {
  it('une heure normale a un seul instant possible', () => {
    expect(candidates('2026-10-24T12:00:00', 'Europe/Brussels').map(utc)).toEqual(['2026-10-24T10:00Z']);
  });

  it('une heure répétée à Bruxelles en a deux (été puis hiver)', () => {
    expect(candidates('2026-10-25T02:15:00', 'Europe/Brussels').map(utc)).toEqual([
      '2026-10-25T00:15Z',
      '2026-10-25T01:15Z',
    ]);
  });

  it('une heure répétée à Londres en a deux, une heure plus tard qu’à Bruxelles', () => {
    expect(candidates('2026-10-25T01:15:00', 'Europe/London').map(utc)).toEqual([
      '2026-10-25T00:15Z',
      '2026-10-25T01:15Z',
    ]);
  });

  it('une heure sautée (passage à l’heure d’été) n’en a aucun', () => {
    expect(candidates('2026-03-29T02:30:00', 'Europe/Brussels')).toEqual([]);
  });

  it('en UTC, il n’y a jamais d’ambiguïté', () => {
    expect(candidates('2026-10-25T01:15:00', 'UTC').map(utc)).toEqual(['2026-10-25T01:15Z']);
  });

  it('refuse une heure murale illisible', () => {
    expect(() => candidates('25/10/2026 02:15', 'Europe/Brussels')).toThrow('Heure murale invalide');
  });
});

describe('sequenceToUtc (la règle de l’ordre)', () => {
  it('Bruxelles, nuit du 25/10 : 02:00 → 02:45 deux fois donne des quarts d’heure consécutifs', () => {
    const wall = ['01:45', '02:00', '02:15', '02:30', '02:45', '02:00', '02:15', '02:30', '02:45', '03:00'];
    const { instants, anomalies } = sequenceToUtc(
      wall.map((hm) => `2026-10-25T${hm}:00`),
      'Europe/Brussels',
    );

    expect(instants.map(utc)).toEqual([
      '2026-10-24T23:45Z', // 01:45 heure d'été (UTC+2)
      '2026-10-25T00:00Z', // 1er 02:00, été
      '2026-10-25T00:15Z',
      '2026-10-25T00:30Z',
      '2026-10-25T00:45Z',
      '2026-10-25T01:00Z', // 2e 02:00, hiver (UTC+1)
      '2026-10-25T01:15Z',
      '2026-10-25T01:30Z',
      '2026-10-25T01:45Z',
      '2026-10-25T02:00Z', // 03:00 hiver
    ]);
    // Les 8 lignes de l'heure répétée ont été levées grâce à l'ordre, aucune n'est rejetée.
    expect(anomalies).toHaveLength(8);
    expect(anomalies.every((a) => a.kind === 'repeated_hour')).toBe(true);
  });

  it('Londres (horloge du boîtier ems-0417) : 01:15 deux fois, comme dans le carnet', () => {
    const wall = ['00:45', '01:00', '01:15', '01:30', '01:45', '01:00', '01:15', '01:30'];
    const { instants } = sequenceToUtc(
      wall.map((hm) => `2026-10-25T${hm}:00`),
      'Europe/London',
    );

    expect(instants.map(utc)).toEqual([
      '2026-10-24T23:45Z',
      '2026-10-25T00:00Z',
      '2026-10-25T00:15Z',
      '2026-10-25T00:30Z',
      '2026-10-25T00:45Z',
      '2026-10-25T01:00Z',
      '2026-10-25T01:15Z',
      '2026-10-25T01:30Z',
    ]);
  });

  it('une suite qui commence au milieu de l’heure répétée : `after` désigne la bonne occurrence', () => {
    // Fenêtre de synchro commençant à 01:15Z : le 1er "01:15" de Londres est donc celui d'hiver.
    const wall = ['2026-10-25T01:15:00', '2026-10-25T01:30:00'];
    const sansAfter = sequenceToUtc(wall, 'Europe/London');
    const avecAfter = sequenceToUtc(wall, 'Europe/London', Date.parse('2026-10-25T01:15:00Z') - 1);

    expect(sansAfter.instants.map(utc)).toEqual(['2026-10-25T00:15Z', '2026-10-25T00:30Z']); // faux : heure d'été
    expect(avecAfter.instants.map(utc)).toEqual(['2026-10-25T01:15Z', '2026-10-25T01:30Z']); // juste : heure d'hiver
  });

  it('un doublon exact est rejeté (null) et signalé, sans casser la suite', () => {
    const { instants, anomalies } = sequenceToUtc(
      ['2026-10-25T10:15:00', '2026-10-25T10:30:00', '2026-10-25T10:30:00', '2026-10-25T10:45:00'],
      'Europe/Brussels',
    );

    expect(instants.map(utc)).toEqual(['2026-10-25T09:15Z', '2026-10-25T09:30Z', null, '2026-10-25T09:45Z']);
    expect(anomalies).toEqual([{ index: 2, localIso: '2026-10-25T10:30:00', kind: 'not_after_previous' }]);
  });

  it('une heure sautée est rejetée (null) et signalée', () => {
    const { instants, anomalies } = sequenceToUtc(['2026-03-29T01:45:00', '2026-03-29T02:00:00'], 'Europe/Brussels');

    expect(instants.map(utc)).toEqual(['2026-03-29T00:45Z', null]);
    expect(anomalies).toEqual([{ index: 1, localIso: '2026-03-29T02:00:00', kind: 'skipped_hour' }]);
  });
});

describe('toLocalIso', () => {
  it('écrit l’heure du site avec son décalage : les deux 02:00 du 25/10 restent distincts', () => {
    expect(toLocalIso(Date.parse('2026-10-25T00:00:00Z'), 'Europe/Brussels')).toBe('2026-10-25T02:00:00+02:00');
    expect(toLocalIso(Date.parse('2026-10-25T01:00:00Z'), 'Europe/Brussels')).toBe('2026-10-25T02:00:00+01:00');
    expect(toLocalIso(Date.parse('2026-10-25T01:00:00Z'), 'UTC')).toBe('2026-10-25T01:00:00+00:00');
  });
});
