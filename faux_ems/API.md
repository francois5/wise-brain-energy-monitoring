# Faux EMS — API de consommation

Un petit service qui joue le rôle de la plateforme d'un fabricant d'EMS. Deux boîtiers y sont raccordés,
chacun branché sur le **compteur général** d'un site, chez **deux organisations différentes**.
Il sert deux jours de mesures au quart d'heure (samedi 24 et dimanche 25 octobre 2026).
Traite-le comme un service distant : tu l'appelles, tu ne le modifies pas.

## Lancer

```bash
node serveur.mjs                 # http://localhost:4010  (Node ≥ 20, aucune dépendance)
```

ou, avec Docker (un `Dockerfile` est fourni dans ce dossier) :

```bash
docker build -t faux-ems . && docker run --rm -p 4010:4010 faux-ems
```

Si le port 4010 est pris sur ta machine, tu peux en choisir un autre (variable `PORT`, ou un autre port publié avec Docker). C'est le seul réglage que tu peux changer.

## Authentification

Chaque appel porte l'en-tête `Authorization: Bearer wise-ems-demo` (jeton de démonstration, sans valeur).

## `GET /v1/meters`

La liste des compteurs. Pour chacun : son identifiant, l'organisation et le site auxquels il appartient, le fuseau du site, le fuseau de l'horloge du boîtier, l'unité, le pas de mesure, la première et la dernière mesure disponibles. Cet appel ne compte pas dans le quota.

## `GET /v1/meters/{id}`

La fiche d'un seul compteur (mêmes champs). Ne compte pas dans le quota.

## `GET /v1/meters/{id}/readings`

| Paramètre | |
|---|---|
| `from` | début, inclus — date ISO 8601 avec fuseau, par ex. `2026-10-24T00:00:00Z` |
| `to` | fin, exclue — même format |
| `limit` | nombre de points par page, 48 au maximum |
| `cursor` | la valeur `next_cursor` de la page précédente |

Réponse :

```json
{
  "meter": "ems-0417",
  "unit": "W",
  "interval_minutes": 15,
  "data": [{ "ts": "2026-10-23T23:00:00", "power_w": 33685, "quality": "measured" }],
  "next_cursor": "…"
}
```

- `ts` : début du quart d'heure, à l'heure de l'horloge du boîtier.
- `power_w` : puissance moyenne sur le quart d'heure, en watts. Positif : le site soutire du réseau ; négatif : il injecte.
- `quality` : `measured`, `estimated` ou `error`.
- `next_cursor` : `null` quand il n'y a plus de page.

## Limites

- Quota : 60 appels aux mesures (`…/readings`) par démarrage du service, tous compteurs confondus ; au-delà, il répond `429`. Les en-têtes `x-quota-limit` et `x-quota-remaining` accompagnent chaque réponse. Relancer le service remet le compteur à zéro.
- Les mesures les plus récentes peuvent arriver avec retard, et une valeur `estimated` peut être remplacée plus tard par la valeur `measured`.

## `GET /health`

Répond `{"status":"ok"}` sans authentification.
