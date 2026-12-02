# Wise Brain · Suivi de consommation

Page « Suivi de consommation » : pour une organisation et un de ses sites, l'énergie soutirée et injectée (kWh)
et sa valeur en euros au prix Belpex day-ahead.

> 🚧 En construction.

## Démarrer

_À venir : `docker compose up`._

## Contenu du dépôt

| Dossier | Rôle |
|---|---|
| `faux_ems/` | l'API de consommation fournie par le case, **copiée sans modification** |
| `donnees/` | le fichier de prix Belpex fourni par le case, tel que la bourse l'exporte |

## Synchronisation et quota de l'EMS

L'EMS n'accorde que **60 appels de mesures par démarrage**, tous compteurs confondus. Une synchro complète des deux jours en coûte 10.

### Ce qui est fait

- **Ne demander que ce qui a pu changer.**
  - `/v1/meters`, gratuit, est lu toutes les 30 s : il dit si de nouvelles données sont arrivées (`last_ts`) et combien de quota il reste.
  - Un marque-page par compteur (`sync_state.synced_until`), qui **ne recule jamais**, évite de recharger ce qui est déjà en base.
- **Les points non définitifs** (estimés, en erreur) sont révisés au plus 3 fois (à +10 min, +30 min, +2 h), puis abandonnés : ils restent affichés comme estimés ou en erreur.
- **En régime établi : 0 appel.**
- **Pages de 48 points**, le maximum autorisé.
- **Une réserve de 10 appels n'est jamais entamée.** Sur un `429`, la synchro s'arrête sans réessayer, puis reprend quand `/v1/meters` montre que le quota est revenu (redémarrage de l'EMS).
- **Démarrage à chaud** : l'état est en base, donc redémarrer la synchro ne coûte aucun appel.
- **Mesuré** : 16 appels pour le scénario complet (vue provisoire au démarrage, puis données tardives), 6 par révision.
- La décision « quoi recharger » tient dans une seule fonction pure : `backend/src/ems/syncWindow.ts`.

### À l'échelle (avec plus de temps)

- **Séparer nouvelles données et révisions.** Aujourd'hui, de nouvelles données relancent un rechargement depuis le plus ancien point non définitif des 3 derniers jours. Avec des données toutes les 15 min et des estimations définitives, ce serait trop coûteux. Il faudrait recharger les nouvelles données depuis le marque-page seulement, et réviser point par point, avec un compteur de tentatives par point.
- **Répartir le quota entre beaucoup de compteurs** : un ordonnanceur (priorité aux compteurs qui ont de nouvelles données), et un historique chargé par morceaux pour un nouveau compteur.
- **Demander au fabricant** un flux des modifications (« ce qui a changé depuis T ») ou des webhooks, qui supprimeraient les révisions par sondage.
- **Surveiller** `sync_state.quota_remaining` et les anomalies `quota_reserve` / `rate_limited`, avec une alerte.

## Décisions et hypothèses

### Hypothèses

- **Le fichier de prix est en ordre chronologique.** C'est le cas de l'export fourni : l'import vérifie que la grille est complète et croissante. C'est la seule façon de distinguer les deux 02:00 du 25/10 (heure d'été puis heure d'hiver), car le fichier ne donne pas le décalage horaire.
  - Impact quantitatif quasi négligeable : seules les 2 heures de la nuit du passage à l'heure d'hiver sont concernées, soit 2 heures par an. Si l'ordre était faux, les prix de ces 8 quarts d'heure seraient intervertis entre les deux heures ; les kWh, eux, resteraient justes.
  - Je le note quand même, pour être explicite sur ce que le code suppose.
  - Pour supprimer cette hypothèse : obtenir un export avec décalage (`2026-10-25T02:00:00+02:00`) ou en UTC.

## Ce que je ferais avec plus de temps

- **Séries temporelles à grande échelle** (des milliers de compteurs, sur des années). La requête de série n'utilise que des fonctions intégrées à PostgreSQL : `generate_series` pour la grille des quarts d'heure, `date_trunc` avec fuseau pour le jour du site. Pour ce volume, elle répond en quelques millisecondes. À l'échelle :
  - TimescaleDB : tables découpées par période, agrégats horaires et journaliers précalculés, compression ;
  - ou, sans extension : partitionnement par mois et table d'agrégats horaires tenue à jour par la synchro.
