// Tout le formatage de l'écran, en français de Belgique. AUCUN calcul ici : on écrit les
// nombres tels que l'API les a calculés.

import type { Coverage } from './api';

export const NO_DATA = '—'; // « pas de données » : jamais 0

// ⚠️ Toujours Intl, jamais toFixed : -33,955 est stocké en machine comme -33,95499…, donc
// (-33.955).toFixed(2) donne "-33.95", alors qu'Intl donne bien "-33,96".
const twoDecimals = new Intl.NumberFormat('fr-BE', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  signDisplay: 'negative', // un tout petit négatif arrondi à zéro s'écrit « 0,00 », pas « -0,00 »
});

export function formatNumber(value: number | null) {
  return value === null ? NO_DATA : twoDecimals.format(value);
}

//   : espace insécable, pour que l'unité ne passe jamais seule à la ligne.
const withUnit = (value: number | null, unit: string) => (value === null ? NO_DATA : `${formatNumber(value)} ${unit}`);
export const formatKwh = (value: number | null) => withUnit(value, 'kWh');
export const formatEur = (value: number | null) => withUnit(value, '€');
export const formatEurPerMwh = (value: number | null) => withUnit(value, '€/MWh');

// ─── Dates et heures ──────────────────────────────────────────────────────────
// L'API donne les débuts de seau à l'heure DU SITE, avec le décalage :
// "2026-10-25T02:00:00+01:00". On lit ce texte tel quel : aucun fuseau à convertir ici.

const WEEKDAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

// "2026-10-24" → "sam. 24/10"
function dayLabel(date: string) {
  const weekday = WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()];
  return `${weekday} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

// "+01:00" → "UTC+1" ; "+05:30" → "UTC+5:30"
function utcOffsetLabel(offset: string) {
  const hours = Number(offset.slice(1, 3));
  const minutes = offset.slice(4, 6);
  return `UTC${offset[0]}${hours}${minutes === '00' ? '' : `:${minutes}`}`;
}

// Libellés des seaux : « sam. 24/10 » (jour) ou « sam. 24/10 08:00 » (heure).
// Quand un libellé apparaît deux fois (l'heure répétée du passage à l'heure d'hiver), on
// précise le décalage : « dim. 25/10 02:00 (UTC+2) » puis « dim. 25/10 02:00 (UTC+1) ».
export function formatBucketLabels(starts: string[], granularity: 'heure' | 'jour') {
  const items = starts.map((start) => ({
    label: granularity === 'jour' ? dayLabel(start.slice(0, 10)) : `${dayLabel(start.slice(0, 10))} ${start.slice(11, 16)}`,
    offset: start.slice(19),
  }));

  const counts = new Map<string, number>(); // TS : une Map de libellés (texte) vers un nombre
  for (const { label } of items) counts.set(label, (counts.get(label) ?? 0) + 1);

  return items.map(({ label, offset }) => ((counts.get(label) ?? 0) > 1 ? `${label} (${utcOffsetLabel(offset)})` : label));
}

// Heure de la dernière synchro, à l'heure du site : « 02/12 18:33 ».
export function formatSyncTime(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat('fr-BE', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

// ─── Complétude ───────────────────────────────────────────────────────────────

// Phrase complète, pour le bandeau : « 196 quarts d'heure : 186 mesurés · 4 estimés · … ».
export function formatCoverage(coverage: Coverage) {
  const parts = [`${coverage.measured} mesurés`];
  if (coverage.estimated > 0) parts.push(`${coverage.estimated} estimés`);
  if (coverage.error > 0) parts.push(`${coverage.error} en erreur`);
  if (coverage.missing > 0) parts.push(`${coverage.missing} sans donnée`);
  const unpriced = coverage.expected - coverage.priced;
  if (unpriced > 0) parts.push(`${unpriced} sans prix (non valorisés)`);
  return `${coverage.expected} quarts d'heure : ${parts.join(' · ')}`;
}

// Version courte, pour une ligne du tableau : « 4/4 », « 2/4 · 2 en erreur », « 4 estimés ».
export function formatCoverageShort(coverage: Coverage) {
  const notes = [];
  if (coverage.estimated > 0) notes.push(`${coverage.estimated} estimés`);
  if (coverage.error > 0) notes.push(`${coverage.error} en erreur`);
  if (coverage.missing > 0) notes.push(`${coverage.missing} sans donnée`);
  const unpriced = coverage.expected - coverage.priced;
  if (unpriced > 0) notes.push(`${unpriced} sans prix`);
  return [`${coverage.measured}/${coverage.expected}`, ...notes].join(' · ');
}

export const isComplete = (coverage: Coverage) =>
  coverage.measured === coverage.expected && coverage.priced === coverage.expected;
