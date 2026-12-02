# Wise Brain · Suivi de consommation

[![CI](https://github.com/francois5/wise-brain-energy-monitoring/actions/workflows/ci.yml/badge.svg)](https://github.com/francois5/wise-brain-energy-monitoring/actions/workflows/ci.yml)

Page « Suivi de consommation » : pour une organisation et un de ses sites, l'énergie soutirée et injectée (kWh)
et sa valeur en euros au prix Belpex day-ahead.

## Démarrer

Prérequis : Docker avec Compose v2.

```bash
docker compose up --build
```

Puis ouvrir **http://localhost:8080**.

Tout démarre dans l'ordre, sans étape manuelle :

1. la base PostgreSQL et le faux EMS ;
2. les migrations, puis l'import du fichier de prix ;
3. la synchro EMS → base, en continu (un passage toutes les 30 s) ;
4. l'API, puis la page (nginx).

**Les 2 premières minutes, les chiffres sont provisoires.** Juste après son démarrage, le faux EMS ne publie pas encore les dernières heures, et sert certaines valeurs sous forme d'estimations. L'écran l'indique (« Données provisoires »). La synchro récupère les données définitives dès qu'elles arrivent : les chiffres sont complets après 2 à 3 minutes.

- **Ports** : 8080 (page), 3000 (API), 4010 (faux EMS), 5432 (base). Pour en changer, copier `.env.example` en `.env` et modifier les valeurs.
- **Repartir de zéro** (base vide) : `docker compose down -v`.

### Développer et tester en local

```bash
docker compose up -d db faux-ems   # la base et le faux EMS seulement

cd backend && npm ci
npm run migrate                    # schéma
npm run import:prices              # prix
npm run sync -- --once             # un passage de synchro (sans --once : en continu)
npm run dev                        # API sur http://localhost:3000

cd ../frontend && npm ci           # dans un autre terminal
npm run dev                        # page sur http://localhost:5173 (/api transmis à l'API)
```

| Commande | Dans | Vérifie |
|---|---|---|
| `npm run typecheck` | `backend/`, `frontend/` | les types TypeScript |
| `npm test` | `backend/` | tests unitaires : heures, CSV, client EMS, décision de synchro (sans base) |
| `npm run test:integration` | `backend/` | tests d'intégration de l'API et non-régression des chiffres (base remplie et synchronisée, environ 3 min après le démarrage) |
| `npm test` | `frontend/` | tests unitaires : formatage, graphes, store, affichage de la page |

## Contenu du dépôt

```
faux EMS ──(synchro, toutes les 30 s)──▶ PostgreSQL ◀──(import)── CSV Belpex
                                             │
                                  API (Fastify) : la requête de série
                                             │
                                  page (Vue 3, servie par nginx)
```

| Dossier | Rôle |
|---|---|
| `backend/migrations/` | le schéma SQL |
| `backend/src/domain/time.ts` | heures murales → instants UTC, avec la règle de l'ordre (heure répétée du changement d'heure) |
| `backend/src/prices/` | lecture stricte du CSV Belpex et import en une transaction |
| `backend/src/ems/` | client du faux EMS, décision de synchro (`syncWindow.ts`), écriture des mesures avec priorité de qualité |
| `backend/src/series/series.sql` | **la requête de série** : tous les chiffres de l'écran (par période et total) en sortent |
| `backend/src/routes.ts` | les routes de l'API, avec validation des paramètres (zod) |
| `backend/src/cli/` | les programmes lancés par Docker Compose : migrations, import, synchro |
| `backend/test/` | `unit/` (sans base) et `integration/` (API et chiffres, contre la vraie base) |
| `frontend/src/stores/` | l'état global de la page (Pinia) : filtres dans l'URL, chargement de la série |
| `frontend/src/pages/`, `frontend/src/components/` | la page, seule reliée au store, et de petits composants sans état |
| `frontend/src/format.ts` | le formatage `fr-BE` (nombres, heures, complétude) |
| `frontend/src/charts/` | les options des graphes ECharts |
| `faux_ems/` | l'API de consommation fournie par le case, **copiée sans modification** |
| `donnees/` | le fichier de prix Belpex fourni par le case, tel que la bourse l'exporte |

## Décisions

- **Des instants, pas des heures murales.** Tout est stocké en UTC (`timestamptz`). Le fuseau de l'horloge du boîtier ne sert qu'à l'ingestion ; celui du site, qu'au découpage en jours et en heures, et à l'affichage.
- **Un seul endroit calcule : `series.sql`.** Soutirage et injection sont séparés et valorisés quart d'heure par quart d'heure, puis additionnés par seau et pour le total, en une requête. Le front affiche, il n'additionne rien.
- **Inconnu ≠ zéro.** Un quart d'heure sans mesure reste `NULL`, jamais 0. La complétude (mesurés, estimés, en erreur, sans donnée, sans prix) accompagne chaque chiffre jusqu'à l'écran.
- **Une mesure n'est jamais dégradée** en estimation, même quand l'EMS redémarre et resert ses valeurs provisoires. L'ordre de l'enum PostgreSQL `error < estimated < measured` fait la priorité.
- **Prix manquant (sam. 24/10 17:15) : non valorisé, et signalé.** Les kWh de ce quart d'heure sont comptés, pas ses euros. Pas d'interpolation : un prix inventé serait un chiffre faux.
- **Un journal des anomalies d'ingestion** (`data_anomaly`) garde la trace de ce qui n'en laisse pas dans les données : doublon ignoré, heure répétée levée, refus `429`… Le journal explique, la donnée fait foi : l'écran calcule la complétude depuis les données.
- **Refuser plutôt qu'importer un chiffre faux** : un fichier de prix douteux est refusé en entier ; une réponse inattendue de l'EMS arrête la synchro.
- **Stack** (celle de Wise Brain) : TypeScript partout, exécuté directement par Node 22 (sans compilation) ; Fastify et zod ; `pg` et du SQL explicite, sans ORM, car le cœur du case est une requête ; Vue 3 et Pinia ; ECharts.

## Hypothèses

- **Les euros ne couvrent que la composante énergie** : prix du marché + 9 €/MWh au soutirage, − 6 €/MWh à l'injection. Hors frais de réseau, taxes et TVA.
- **Un seul compteur général actif par site.**
- **Prix moyen du marché** : moyenne simple des prix au quart d'heure de la période, non pondérée par la consommation.
- **Les estimations sont comptées** (c'est la meilleure valeur disponible) et signalées dans la complétude.
- **Le fichier de prix est en ordre chronologique.** C'est la seule façon de distinguer les deux 02:00 du 25/10, car il ne donne pas le décalage horaire. Impact quasi négligeable (8 quarts d'heure par an, et les kWh restent justes), mais je préfère le dire. Pour lever l'hypothèse : un export avec décalage, ou en UTC.

## Anomalies des sources et leur traitement

| Source | Anomalie | Traitement |
|---|---|---|
| EMS | `ts` à l'heure de l'horloge du boîtier (Londres, UTC), sans décalage | converti en instant à l'ingestion |
| EMS | heure répétée du 25/10 (à Londres, 01:00–01:45 deux fois) | règle de l'ordre (`domain/time.ts`) |
| EMS | chaque page recommence par le dernier point de la précédente | point retiré **avant** la conversion horaire |
| EMS | quota de 60 appels, `429` sans délai indiqué | synchro incrémentale, réserve, pas de nouvel essai |
| EMS | dernières heures publiées ~2 min après le démarrage, estimations provisoires | détection par `last_ts`, révisions, « Données provisoires » à l'écran |
| EMS | mesures en erreur (`power_w: null`), une heure sans mesure (dim. 10:00) | `NULL`, jamais 0 ; zone « pas de données » |
| CSV | virgule décimale, heure répétée du 25/10 | lecture stricte, règle de l'ordre |
| CSV | doublon exact (25/10 10:30) | gardé une fois, signalé |
| CSV | prix manquant (24/10 17:15), 9 prix négatifs | non valorisé et signalé ; négatifs affichés tels quels |

## Calculs

- **kWh** = puissance moyenne (W) × 15 min = `power_w / 4000`
- **Coût du soutirage (€)** = kWh soutirés × (prix + 9) / 1000 · **Valeur de l'injection (€)** = kWh injectés × (prix − 6) / 1000, quart d'heure par quart d'heure
- Arrondi à l'affichage seulement, avec `Intl` (jamais `toFixed`, qui arrondit mal −33,955).

## API

| Route | Renvoie |
|---|---|
| `GET /api/health` | 200 si l'API et la base répondent |
| `GET /api/organisations` | les organisations |
| `GET /api/organisations/:orgId/sites` | leurs sites, et les jours couverts par des mesures |
| `GET /api/organisations/:orgId/sites/:siteId/series?from=2026-10-24&to=2026-10-25&granularity=heure` | la série : `points` par heure ou par jour du site, `totals`, complétude, état des données |

Paramètres invalides : `400` avec le détail. Site d'une autre organisation : `404`, comme un site inexistant.

## Synchronisation et quota de l'EMS

L'EMS n'accorde que **60 appels de mesures par démarrage**, tous compteurs confondus ; une synchro complète en coûte 10.

- **Regarder gratuitement, ne charger que ce qui a changé.** Toutes les 30 s, `/v1/meters` (gratuit) dit si de nouvelles données sont arrivées. Un marque-page par compteur, qui ne recule jamais, évite de recharger ce qui est en base. En régime établi : 0 appel.
- **Les points estimés ou en erreur** sont révisés 3 fois au plus (+10 min, +30 min, +2 h), puis laissés tels quels, signalés.
- **Garde-fous** : pages de 48 points (le maximum) ; réserve de 10 appels jamais entamée ; sur `429`, arrêt sans nouvel essai ; redémarrer la synchro ne coûte rien (état en base).
- **Mesuré** : 16 appels pour un démarrage complet (vue provisoire, puis données tardives), 6 par révision.
- La décision « quoi recharger » tient dans une fonction pure : `backend/src/ems/syncWindow.ts`.
- **Pourquoi 30 s** : c'est calé sur la démo, où l'EMS publie ses dernières heures ~2 min après son démarrage. En production, les mesures arrivent au quart d'heure : on regarderait toutes les 5 min (`SYNC_INTERVAL_SECONDS`).

## Limites connues

- **Pas d'authentification** : l'API ne sait pas qui l'appelle. L'isolation se limite à vérifier qu'un site appartient à l'organisation de l'URL.
- **La synchro relance les révisions à chaque nouvelle donnée** : très bien pour la démo, trop coûteux avec des mesures toutes les 15 min (voir ci-dessous).
- **Les types de l'API sont dupliqués** entre le backend et le frontend.
- **Le JavaScript de la page pèse 229 ko compressé**, surtout à cause d'ECharts.
- **Les tests d'intégration supposent une base remplie et synchronisée**, plutôt qu'un jeu de données figé.

## Ce que je ferais avec plus de temps

- **Sécurité** : authentification, droits des utilisateurs par organisation, Row-Level Security dans PostgreSQL.
- **Synchro à l'échelle** : séparer nouvelles données (depuis le marque-page) et révisions (point par point) ; répartir le quota entre les compteurs ; demander au fabricant des webhooks ou un flux « ce qui a changé depuis T ».
- **Séries temporelles à grande échelle** : TimescaleDB (agrégats horaires précalculés, compression), ou partitionnement par mois et table d'agrégats tenue à jour par la synchro.
- **Tarifs** : des frais par contrat et par période, au lieu de deux réglages.
- **Prix** : import automatique chaque jour, avec une alerte en cas de trou.
- **Produit** : alerte d'injection à prix négatif (écrêter, décaler une charge), solde net, comparaison avec la période précédente, export CSV.
- **Front** : graphes chargés à part, types partagés avec l'API (OpenAPI), tests de non-régression UI (Playwright).
