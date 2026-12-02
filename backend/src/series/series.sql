-- LA requête de série : tous les chiffres de l'écran (par période ET le total) sortent d'ici.
-- Le front ne fait aucun calcul.
--
-- Paramètres :
--   $1 site · $2 premier jour · $3 dernier jour (inclus), au format 'AAAA-MM-JJ', jours DU SITE
--   $4 'hour' ou 'day' · $5 frais de soutirage · $6 frais d'injection (€/MWh)
--
-- Se lance aussi telle quelle dans psql, en remplaçant $1…$6 par des valeurs.

WITH site_info AS (
  SELECT id, timezone, market_zone FROM site WHERE id = $1
),

-- 1. Les bornes de la période : minuit du 1er jour et minuit du lendemain du dernier jour,
--    à l'heure DU SITE (« le jour du site »), converties en instants.
period AS (
  SELECT ($2::date)::timestamp     AT TIME ZONE timezone AS period_start,
         ($3::date + 1)::timestamp AT TIME ZONE timezone AS period_end,
         timezone, market_zone
  FROM site_info
),

-- 2. La grille : TOUS les quarts d'heure attendus, qu'il y ait une mesure ou non
--    (la boîte d'œufs : on crée tous les emplacements avant d'y poser les mesures).
--    Le dimanche 25/10 en compte 100, pas 96.
grid AS (
  SELECT ts, timezone, market_zone
  FROM period,
       generate_series(period_start, period_end - interval '15 minutes', interval '15 minutes') AS ts
),

-- 3. Chaque quart d'heure avec sa mesure et son prix, s'ils existent (LEFT JOIN : un quart
--    d'heure sans mesure reste dans la grille, avec des NULL), et le seau (heure ou jour) où
--    il tombe. date_trunc(…, timezone) découpe à l'heure du site et garde le décalage : les
--    deux « 02:00 » du 25/10 font deux seaux distincts.
quarters AS (
  SELECT date_trunc($4, grid.ts, grid.timezone) AS bucket,
         grid.ts,
         reading.power_w,
         reading.quality,
         price.price_eur_mwh AS price
  FROM grid
  LEFT JOIN meter                        ON meter.site_id = $1   -- hypothèse : un compteur par site
  LEFT JOIN consumption_reading AS reading ON reading.meter_id = meter.id AND reading.ts = grid.ts
  LEFT JOIN market_price AS price          ON price.zone = grid.market_zone AND price.ts = grid.ts
)

-- 4. Les sommes, par seau ET pour toute la période (GROUPING SETS), toujours à partir des
--    quarts d'heure : soutirage et injection sont séparés et valorisés quart d'heure par quart
--    d'heure, puis additionnés.
SELECT
  GROUPING(bucket) = 1                                    AS is_total,   -- la ligne du total
  min(ts)                                                 AS start_ts,
  max(ts) + interval '15 minutes'                         AS end_ts,

  -- Complétude : ce qui compose chaque chiffre.
  count(*)                                                AS q_expected,
  count(*) FILTER (WHERE quality = 'measured')            AS q_measured,
  count(*) FILTER (WHERE quality = 'estimated')           AS q_estimated,
  count(*) FILTER (WHERE quality = 'error')               AS q_error,
  count(*) FILTER (WHERE quality IS NULL)                 AS q_missing,
  count(price)                                            AS q_priced,

  -- Énergie : W moyens sur 15 min → kWh = W / 4000. FILTER (power_w IS NOT NULL) : un seau
  -- sans aucune mesure donne NULL (« pas de données »), jamais 0. Un vrai zéro reste 0.
  sum(greatest(power_w, 0))  FILTER (WHERE power_w IS NOT NULL) / 4000.0 AS withdrawn_kwh,
  sum(greatest(-power_w, 0)) FILTER (WHERE power_w IS NOT NULL) / 4000.0 AS injected_kwh,

  -- Euros : W × €/MWh / 4 000 000 (1 W pendant 15 min = 0,25 Wh = 0,00000025 MWh).
  -- Un quart d'heure sans prix n'est pas valorisé (et il est compté à part dans q_priced).
  sum(greatest(power_w, 0) * (price + $5::numeric))
    FILTER (WHERE power_w IS NOT NULL AND price IS NOT NULL) / 4000000.0 AS withdrawal_cost_eur,
  sum(greatest(-power_w, 0) * (price - $6::numeric))
    FILTER (WHERE power_w IS NOT NULL AND price IS NOT NULL) / 4000000.0 AS injection_value_eur,

  -- Prix moyen du marché : moyenne des prix des quarts d'heure (pas une moyenne de moyennes).
  avg(price)                                              AS avg_market_price_eur_mwh
FROM quarters
GROUP BY GROUPING SETS ((bucket), ())
ORDER BY is_total, start_ts;  -- les seaux dans l'ordre, puis le total en dernier
