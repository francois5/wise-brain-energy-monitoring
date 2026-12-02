-- Schéma initial. Appliqué une seule fois par `npm run migrate`, dans une transaction :
-- si une instruction échoue, rien n'est créé.
--
-- Principe : on stocke des INSTANTS (timestamptz, en UTC), jamais des heures murales.
-- Le fuseau de l'horloge du boîtier ne sert qu'à l'ingestion ; celui du site, qu'à l'affichage.

-- ─── Qui : organisations, sites, compteurs ────────────────────────────────────

CREATE TABLE organisation (
  id   text PRIMARY KEY,                 -- identifiant de l'EMS, ex. 'org-brasserie'
  name text NOT NULL
);

CREATE TABLE site (
  id              text PRIMARY KEY,      -- ex. 'site-production'
  organisation_id text NOT NULL REFERENCES organisation(id),
  name            text NOT NULL,
  timezone        text NOT NULL,         -- 'Europe/Brussels' : définit « le jour du site »
  market_zone     text NOT NULL DEFAULT 'BE'
);
CREATE INDEX site_organisation_idx ON site (organisation_id);

-- Le boîtier EMS porte le fuseau de SON horloge (Londres, UTC…), qui peut différer de celui
-- du site. Un boîtier remplacé ne casse pas l'historique du site.
-- Hypothèse : un seul compteur général actif par site.
CREATE TABLE meter (
  id               text PRIMARY KEY,     -- ex. 'ems-0417'
  site_id          text NOT NULL REFERENCES site(id),
  clock_timezone   text NOT NULL,
  interval_minutes smallint NOT NULL CHECK (interval_minutes > 0)
);
CREATE INDEX meter_site_idx ON meter (site_id);

-- ─── Mesures de consommation ──────────────────────────────────────────────────

-- L'ORDRE de cet enum EST la priorité de qualité : 'error' < 'estimated' < 'measured'.
-- Une valeur ne remplace jamais une valeur de meilleure qualité (voir l'upsert de la synchro).
CREATE TYPE reading_quality AS ENUM ('error', 'estimated', 'measured');

CREATE TABLE consumption_reading (
  meter_id  text            NOT NULL REFERENCES meter(id),
  ts        timestamptz     NOT NULL,    -- début du quart d'heure
  power_w   integer,                     -- puissance moyenne sur le pas : > 0 soutirage, < 0 injection ;
                                         -- NULL si erreur
  quality   reading_quality NOT NULL,
  source_ts text            NOT NULL,    -- ts brut du boîtier (heure de SON horloge), pour la traçabilité
  synced_at timestamptz     NOT NULL DEFAULT now(),
  PRIMARY KEY (meter_id, ts),            -- une seule ligne par compteur et par quart d'heure
  CHECK (power_w IS NOT NULL OR quality = 'error')
);

-- ─── Prix du marché ───────────────────────────────────────────────────────────

-- Une ligne par import du fichier CSV, avec son rapport (lues, insérées, doublons…).
CREATE TABLE price_import (
  id          bigserial PRIMARY KEY,
  file_name   text  NOT NULL,
  file_sha256 text  NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now(),
  report      jsonb NOT NULL
);

CREATE TABLE market_price (
  zone          text          NOT NULL,  -- 'BE'
  ts            timestamptz   NOT NULL,  -- début du quart d'heure
  price_eur_mwh numeric(10,2) NOT NULL,  -- numeric et pas float : pas d'erreur d'arrondi sur des euros
  import_id     bigint        NOT NULL REFERENCES price_import(id),
  PRIMARY KEY (zone, ts)
);

-- ─── État de la synchronisation ───────────────────────────────────────────────

-- Un marque-page par compteur : jusqu'où les données sont définitives.
CREATE TABLE sync_state (
  meter_id          text PRIMARY KEY REFERENCES meter(id),
  synced_until      timestamptz,         -- filigrane : ne recule jamais
  last_success_at   timestamptz,
  revision_attempts integer NOT NULL DEFAULT 0,
  next_revision_at  timestamptz,
  quota_remaining   integer,
  last_error        text
);

-- ─── Journal des anomalies d'ingestion ────────────────────────────────────────

-- Garde la trace de ce qui ne laisse pas de trace dans les données : un doublon ignoré,
-- une heure répétée levée, un refus 429… Alimenté par l'import des prix et par la synchro.
-- « Le journal explique, la donnée fait foi » : l'écran calcule la complétude depuis les
-- données (mesures et prix présents ou non), pas depuis ce journal.
CREATE TABLE data_anomaly (
  id            bigserial PRIMARY KEY,
  source        text        NOT NULL,    -- d'où vient l'anomalie : 'belpex_csv', 'ems_sync'
  kind          text        NOT NULL,    -- quoi : 'duplicate_row', 'missing_price', 'repeated_hour'…
  severity      text        NOT NULL CHECK (severity IN ('info', 'warning', 'error')),
  subject       text,                    -- sur quoi : zone de prix ('BE'), compteur ('ems-0417')…
  ts            timestamptz,             -- le quart d'heure concerné, s'il y en a un
  details       jsonb       NOT NULL DEFAULT '{}',
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now(),
  -- Idempotence : rejouer l'import ne crée pas de doublon, il met à jour last_seen_at.
  -- NULLS NOT DISTINCT : deux NULL comptent comme égaux (sinon un ts NULL ne bloquerait rien).
  UNIQUE NULLS NOT DISTINCT (source, kind, subject, ts)
);
