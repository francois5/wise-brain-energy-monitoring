<!--
  La page « Suivi de consommation ». C'est le SEUL composant relié au store : il lit l'état,
  le passe en props aux petits composants, et traduit leurs événements en actions du store.
-->
<script setup lang="ts">
import { onMounted } from 'vue';
import PeriodFilters from '../components/PeriodFilters.vue';
import { useConsumptionStore } from '../stores/consumptionStore';

const store = useConsumptionStore();
onMounted(() => store.loadOrganisations());
</script>

<template>
  <main>
    <h1>Suivi de consommation</h1>

    <p v-if="store.catalogError" role="alert">Impossible de charger les organisations : {{ store.catalogError }}</p>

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

    <p v-if="store.seriesLoading">Chargement…</p>
    <p v-else-if="store.seriesError" role="alert">Impossible de charger la série : {{ store.seriesError }}</p>

    <!-- Provisoire (étape 13) : on vérifie seulement que les bons chiffres arrivent.
         Le bandeau, les graphes et le tableau viennent aux étapes 14 à 17. -->
    <section v-else-if="store.series">
      <p>
        {{ store.series.site.name }} · {{ store.series.period.start }} → {{ store.series.period.end }} ·
        {{ store.series.points.length }} points · données {{ store.series.dataStatus.provisional ? 'provisoires' : 'à jour' }}
      </p>
      <pre>{{ store.series.totals }}</pre>
    </section>
  </main>
</template>
