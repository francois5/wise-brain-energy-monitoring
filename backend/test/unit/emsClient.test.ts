import { describe, expect, it } from 'vitest';
import { createEmsClient, QuotaExhaustedError } from '../../src/ems/emsClient.ts';

const meter = {
  id: 'ems-0417',
  organisation: { id: 'org-brasserie', name: 'Brasserie du Canal' },
  site: { id: 'site-production', name: 'Site de production', timezone: 'Europe/Brussels' },
  clock_timezone: 'Europe/London',
  interval_minutes: 15,
  first_ts: '2026-10-25T00:45:00',
  last_ts: '2026-10-25T02:00:00',
};

const reading = (ts: string, power_w: number) => ({ ts, power_w, quality: 'measured' });

// Un faux EMS qui sert des pages préparées à l'avance, dans l'ordre, et note les URL appelées.
function fakeEms(pages: object[], status = 200) {
  const calls: string[] = [];
  const fetchFn = async (url: string | URL | Request) => {
    calls.push(String(url));
    const body = pages[calls.length - 1] ?? {};
    return new Response(JSON.stringify(body), { status, headers: { 'x-quota-remaining': String(60 - calls.length) } });
  };
  return { client: createEmsClient('http://ems', 'jeton', fetchFn), calls };
}

const utc = (ms: number) => new Date(ms).toISOString().slice(0, 16) + 'Z';

describe('fetchReadings', () => {
  it('suit le curseur et retire le point de chevauchement, AVANT la conversion (heure répétée de Londres)', async () => {
    // Horloge de Londres, nuit du 25/10 : 01:00 → 01:45 deux fois. La page 2 recommence par
    // le dernier point de la page 1 (le 1er "01:30"), comme le vrai EMS.
    const { client, calls } = fakeEms([
      { data: [reading('2026-10-25T00:45:00', 1), reading('2026-10-25T01:00:00', 2), reading('2026-10-25T01:15:00', 3), reading('2026-10-25T01:30:00', 4)], next_cursor: 'Mg' },
      { data: [reading('2026-10-25T01:30:00', 4), reading('2026-10-25T01:45:00', 5), reading('2026-10-25T01:00:00', 6), reading('2026-10-25T01:15:00', 7)], next_cursor: 'Mw' },
      { data: [reading('2026-10-25T01:15:00', 7), reading('2026-10-25T01:30:00', 8), reading('2026-10-25T01:45:00', 9), reading('2026-10-25T02:00:00', 10)], next_cursor: null },
    ]);

    const result = await client.fetchReadings(meter, Date.parse('2026-10-24T23:45:00Z'), Date.parse('2026-10-25T02:15:00Z'));

    // 10 points distincts, au quart d'heure, dans l'ordre : aucun doublon, aucune heure perdue.
    expect(result.readings.map((r) => [utc(r.ts), r.powerW])).toEqual([
      ['2026-10-24T23:45Z', 1],
      ['2026-10-25T00:00Z', 2],
      ['2026-10-25T00:15Z', 3],
      ['2026-10-25T00:30Z', 4],
      ['2026-10-25T00:45Z', 5],
      ['2026-10-25T01:00Z', 6], // 2e "01:00" : heure d'hiver
      ['2026-10-25T01:15Z', 7],
      ['2026-10-25T01:30Z', 8],
      ['2026-10-25T01:45Z', 9],
      ['2026-10-25T02:00Z', 10],
    ]);
    expect(result.rejected).toEqual([]);
    expect(result.calls).toBe(3);
    expect(result.quotaRemaining).toBe(57);
    // Le curseur de la page précédente est bien renvoyé, avec limit=48 et des dates en UTC.
    expect(calls[1]).toContain('cursor=Mg');
    expect(calls[0]).toContain('limit=48');
    expect(calls[0]).toContain('from=2026-10-24T23%3A45%3A00.000Z');
  });

  it('une fenêtre qui commence dans la 2e occurrence de l’heure répétée garde la bonne heure', async () => {
    const { client } = fakeEms([
      { data: [reading('2026-10-25T01:15:00', 7), reading('2026-10-25T01:30:00', 8)], next_cursor: null },
    ]);
    const result = await client.fetchReadings(meter, Date.parse('2026-10-25T01:15:00Z'), Date.parse('2026-10-25T01:45:00Z'));
    expect(result.readings.map((r) => utc(r.ts))).toEqual(['2026-10-25T01:15Z', '2026-10-25T01:30Z']);
  });

  it('garde null pour une mesure en erreur (jamais 0)', async () => {
    const { client } = fakeEms([
      { data: [{ ts: '2026-10-24T07:00:00', power_w: null, quality: 'error' }], next_cursor: null },
    ]);
    const result = await client.fetchReadings(meter, Date.parse('2026-10-24T06:00:00Z'), Date.parse('2026-10-24T06:15:00Z'));
    expect(result.readings[0]).toMatchObject({ powerW: null, quality: 'error' });
  });

  it('429 : lève QuotaExhaustedError, sans réessayer', async () => {
    const { client, calls } = fakeEms([], 429);
    await expect(client.fetchReadings(meter, 0, 15 * 60_000)).rejects.toBeInstanceOf(QuotaExhaustedError);
    expect(calls).toHaveLength(1);
  });

  it('refuse une réponse inattendue (validation zod)', async () => {
    const { client } = fakeEms([{ data: [{ ts: '2026-10-24T07:00:00', power_w: '12', quality: 'measured' }], next_cursor: null }]);
    await expect(client.fetchReadings(meter, 0, 15 * 60_000)).rejects.toThrow();
  });
});
