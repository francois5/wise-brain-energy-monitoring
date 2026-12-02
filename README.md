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

## Décisions et hypothèses

### Hypothèses

- **Le fichier de prix est en ordre chronologique.** C'est le cas de l'export fourni : l'import vérifie que la grille est complète et croissante. C'est la seule façon de distinguer les deux 02:00 du 25/10 (heure d'été puis heure d'hiver), car le fichier ne donne pas le décalage horaire.
  - Impact quantitatif quasi négligeable : seules les 2 heures de la nuit du passage à l'heure d'hiver sont concernées, soit 2 heures par an. Si l'ordre était faux, les prix de ces 8 quarts d'heure seraient intervertis entre les deux heures ; les kWh, eux, resteraient justes.
  - Je le note quand même, pour être explicite sur ce que le code suppose.
  - Pour supprimer cette hypothèse : obtenir un export avec décalage (`2026-10-25T02:00:00+02:00`) ou en UTC.

## Ce que je ferais avec plus de temps

_À compléter._
