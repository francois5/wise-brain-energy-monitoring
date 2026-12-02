<!--
  La page « Suivi de consommation ». C'est le SEUL composant relié au store : il lit l'état,
  le passe en props aux petits composants (sans état), et traduit leurs événements en actions
  du store. Aucun calcul ici : tous les chiffres viennent de l'API.
-->
<script setup lang="ts">
import { computed, onMounted } from 'vue';
import DataCompletenessNotice from '../components/DataCompletenessNotice.vue';
import DataStatusBadge from '../components/DataStatusBadge.vue';
import EnergyChart from '../components/EnergyChart.vue';
import FinanceChart from '../components/FinanceChart.vue';
import KeyFiguresBanner from '../components/KeyFiguresBanner.vue';
import PeriodFilters from '../components/PeriodFilters.vue';
import SeriesValuesTable from '../components/SeriesValuesTable.vue';
import ViewTabs from '../components/ViewTabs.vue';
import { formatBucketLabels } from '../format';
import { useConsumptionStore } from '../stores/consumptionStore';

const store = useConsumptionStore();
onMounted(() => store.loadOrganisations());

// Libellés des seaux (« sam. 24/10 08:00 »…), partagés par le graphe et le tableau. On se fie à
// la granularité de la RÉPONSE, pas du filtre : pendant un rechargement, la série affichée est
// encore l'ancienne.
const labels = computed(() => {
  const series = store.series;
  if (!series) return [];
  const granularity = series.granularity === 'heure' || series.granularity === 'hour' ? 'heure' : 'jour';
  return formatBucketLabels(series.points.map((point) => point.start), granularity);
});

// Aucune mesure sur toute la période (ni mesurée, ni estimée) : on le dit au lieu d'un graphe vide.
const hasNoData = computed(() => {
  const coverage = store.series?.totals.coverage;
  return coverage !== undefined && coverage.measured + coverage.estimated === 0;
});
</script>

<template>
  <header class="page-header">
    <div class="page-header__title">
      <span class="page-header__brand">Wise Brain</span>
      <h1>Suivi de consommation</h1>
    </div>
    <DataStatusBadge :data-status="store.series?.dataStatus ?? null" :time-zone="store.currentSite?.timezone ?? 'Europe/Brussels'" />
  </header>

  <main class="page">
    <p v-if="store.catalogError" class="page__error" role="alert">
      Impossible de charger les organisations : {{ store.catalogError }}
    </p>

    <PeriodFilters
      :organisations="store.organisations"
      :sites="store.sites"
      :filters="store.filters"
      :data-range="store.currentSite?.dataRange ?? null"
      @select-organisation="store.selectOrganisation"
      @select-site="store.selectSite"
      @change-period="store.setPeriod"
      @change-granularity="store.setGranularity"
    />

    <ViewTabs :active-tab="store.filters.tab" @select="store.setTab" />

    <p v-if="store.seriesError" class="page__error" role="alert">Impossible de charger la série : {{ store.seriesError }}</p>
    <p v-else-if="!store.series && store.seriesLoading" class="page__loading">Chargement…</p>

    <!-- Pendant un rechargement, on garde la série précédente, atténuée, plutôt qu'un écran vide. -->
    <section v-else-if="store.series" class="page__content" :class="{ 'page__content--loading': store.seriesLoading }" :aria-busy="store.seriesLoading">
      <KeyFiguresBanner :totals="store.series.totals" :fees="store.series.fees" :active-tab="store.filters.tab" />
      <DataCompletenessNotice :coverage="store.series.totals.coverage" />

      <p v-if="hasNoData" class="page__empty">Aucune mesure sur cette période.</p>
      <template v-else>
        <EnergyChart v-if="store.filters.tab === 'energie'" :points="store.series.points" :labels="labels" />
        <FinanceChart v-else :points="store.series.points" :labels="labels" />
      </template>

      <SeriesValuesTable :points="store.series.points" :totals="store.series.totals" :labels="labels" />
    </section>
  </main>
</template>

<style scoped>
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 14px 24px;
  background: var(--wise-deep-green);
  color: #ffffff;
  border-bottom: 4px solid var(--wise-gold);
}
.page-header__title {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.page-header__brand {
  color: var(--wise-gold);
  font-weight: 700;
}
h1 {
  margin: 0;
  font-size: 1.3rem;
  font-weight: 600;
}
.page {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px 24px 48px;
}
.page__content--loading {
  opacity: 0.55;
  transition: opacity 0.2s;
}
.page__error {
  padding: 10px 14px;
  border-radius: var(--radius);
  background: #fbe9e7;
  color: #8a1c0f;
}
.page__loading,
.page__empty {
  padding: 24px;
  text-align: center;
  color: var(--wise-sage);
}
</style>
