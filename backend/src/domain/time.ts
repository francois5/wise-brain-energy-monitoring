// Conversion d'heures murales en instants UTC, sans dépendance : Intl suffit (fourni par Node).
//
// Le piège du case : les deux sources donnent des heures murales SANS décalage, par exemple
// "2026-10-25T02:15:00". Au passage à l'heure d'hiver, une même heure murale existe deux fois
// (à Bruxelles, 02:00 → 02:59 se répète ; à Londres, 01:00 → 01:59). Rien dans la ligne ne dit
// laquelle des deux on lit : seul l'ORDRE des lignes permet de trancher.
//
// Un instant est un nombre de millisecondes depuis le 1/1/1970 UTC, comme Date.now().

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// Un formateur Intl par fuseau, créé une seule fois : le créer coûte plus cher que de s'en servir.
// TS : <string, Intl.DateTimeFormat> dit ce que contient la Map (clés texte, formateurs en valeurs).
const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23', // 00 à 23, pas de AM/PM
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

// Heure murale "AAAA-MM-JJTHH:MM:SS" qu'affiche une horloge réglée sur `timeZone` à l'instant `ms`.
export function wallTime(ms: number, timeZone: string) {
  const parts = formatterFor(timeZone).formatToParts(new Date(ms));
  const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}`;
}

// Décalage du fuseau par rapport à UTC, en minutes, à l'instant `ms`.
// Bruxelles : +120 en été, +60 en hiver. Londres : +60 en été, 0 en hiver.
// Astuce : on relit l'heure murale comme si c'était de l'UTC ; l'écart avec `ms` est le décalage.
export function offsetMinutes(ms: number, timeZone: string) {
  return (Date.parse(wallTime(ms, timeZone) + 'Z') - ms) / MINUTE_MS;
}

// Tous les instants dont l'heure murale dans `timeZone` vaut `localIso`, du plus tôt au plus tard :
//   - 1 en temps normal ;
//   - 2 pour une heure répétée (passage à l'heure d'hiver) ;
//   - 0 pour une heure sautée (passage à l'heure d'été, ex. 02:30 le 29/03/2026 à Bruxelles).
export function candidates(localIso: string, timeZone: string) {
  const asIfUtc = Date.parse(localIso + 'Z');
  if (Number.isNaN(asIfUtc)) throw new Error(`Heure murale invalide : ${localIso}`);

  // Les décalages possibles autour de cette date : en pratique, celui d'été et celui d'hiver.
  const offsets = new Set<number>(); // TS : <number> = un ensemble de nombres
  for (const days of [-2, -1, 0, 1, 2]) {
    offsets.add(offsetMinutes(asIfUtc + days * DAY_MS, timeZone));
  }

  // Pour chaque décalage, l'instant qu'il donnerait ; on ne garde que ceux qui retombent bien
  // sur la même heure murale (c'est-à-dire où ce décalage était réellement en vigueur).
  const found = [];
  for (const offset of offsets) {
    const ms = asIfUtc - offset * MINUTE_MS;
    if (offsetMinutes(ms, timeZone) === offset) found.push(ms);
  }
  return found.sort((a, b) => a - b);
}

// TS : `type` donne un nom à une forme d'objet. Il ne sert qu'à la vérification et disparaît
// à l'exécution. `'a' | 'b'` = une seule de ces valeurs texte est permise.
export type TimeAnomaly = {
  index: number; // position de la ligne dans la suite
  localIso: string;
  kind:
    | 'repeated_hour' // heure répétée : levée grâce à l'ordre (simple information)
    | 'skipped_hour' // heure qui n'existe pas dans ce fuseau : ligne rejetée
    | 'not_after_previous'; // pas après la ligne précédente (doublon, retour en arrière) : rejetée
};

// Convertit une suite CHRONOLOGIQUE d'heures murales en instants.
//
// La règle de l'ordre : pour chaque ligne, on prend le plus petit candidat STRICTEMENT après
// l'instant de la ligne précédente. À la 1re occurrence de 02:15, le candidat d'été suffit ;
// à la 2e, celui d'été est déjà passé, il reste celui d'hiver.
//
// `after` : la première ligne doit tomber strictement après cet instant. Indispensable quand la
// suite commence AU MILIEU d'une heure répétée (une fenêtre de synchro qui démarre à la 2e
// occurrence de 01:15 à Londres) : sans lui, la 1re ligne prendrait la 1re occurrence.
//
// Résultat : `instants[i]` est l'instant de la ligne i, ou null si la ligne est rejetée ;
// `anomalies` dit ce qui a été levé ou rejeté, et où.
export function sequenceToUtc(localIsos: string[], timeZone: string, after = -Infinity) {
  const instants: (number | null)[] = []; // TS : un tableau de nombres ou de null
  const anomalies: TimeAnomaly[] = [];
  let previous = after;

  for (const [index, localIso] of localIsos.entries()) {
    const options = candidates(localIso, timeZone);

    if (options.length === 0) {
      anomalies.push({ index, localIso, kind: 'skipped_hour' });
      instants.push(null);
      continue;
    }
    if (options.length > 1) {
      anomalies.push({ index, localIso, kind: 'repeated_hour' });
    }

    const next = options.find((ms) => ms > previous);
    if (next === undefined) {
      anomalies.push({ index, localIso, kind: 'not_after_previous' });
      instants.push(null);
      continue;
    }

    instants.push(next);
    previous = next;
  }

  return { instants, anomalies };
}

// Instant → heure murale du fuseau AVEC son décalage, par exemple "2026-10-25T02:00:00+01:00".
// L'API renvoie les débuts et fins de période sous cette forme : le front n'a aucun fuseau à
// deviner, et les deux « 02:00 » du 25/10 restent distincts (+02:00 puis +01:00).
export function toLocalIso(ms: number, timeZone: string) {
  const offset = offsetMinutes(ms, timeZone);
  const sign = offset < 0 ? '-' : '+';
  const hours = String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0');
  const minutes = String(Math.abs(offset) % 60).padStart(2, '0');
  return `${wallTime(ms, timeZone)}${sign}${hours}:${minutes}`;
}
