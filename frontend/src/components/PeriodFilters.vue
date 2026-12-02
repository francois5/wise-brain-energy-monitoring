<!--
  Les filtres : organisation, site, période, granularité.
  Composant SANS ÉTAT : il affiche les props et signale chaque choix par un événement.
  C'est la page qui appelle le store.
-->
<script setup lang="ts">
import { computed } from 'vue';
import type { Organisation, Site } from '../api';
import type { Filters } from '../urlState';

// TS : defineProps<{ … }>() déclare les props ET leur type ; Vue vérifie qu'on les passe.
const props = defineProps<{
  organisations: Organisation[];
  sites: Site[];
  filters: Filters;
  dataRange: { from: string; to: string } | null; // jours couverts par les données du site
}>();

// TS : defineEmits<{ nom: [paramètres] }>() déclare les événements et ce qu'ils transportent.
const emit = defineEmits<{
  selectOrganisation: [orgId: string];
  selectSite: [siteId: string];
  changePeriod: [from: string, to: string];
  changeGranularity: [granularity: 'heure' | 'jour'];
}>();

// v-model sur une valeur calculée : la lecture vient des props, l'écriture émet un événement.
// Le composant ne garde donc aucun état à lui.
const organisation = computed({
  get: () => props.filters.org,
  set: (orgId) => emit('selectOrganisation', orgId),
});
const site = computed({
  get: () => props.filters.site,
  set: (siteId) => emit('selectSite', siteId),
});
const from = computed({
  get: () => props.filters.from,
  set: (value) => emit('changePeriod', value, props.filters.to),
});
const to = computed({
  get: () => props.filters.to,
  set: (value) => emit('changePeriod', props.filters.from, value),
});
</script>

<template>
  <section class="period-filters" aria-label="Filtres">
    <label>
      Organisation
      <select v-model="organisation">
        <option v-for="org in organisations" :key="org.id" :value="org.id">{{ org.name }}</option>
      </select>
    </label>

    <label>
      Site
      <select v-model="site" :disabled="sites.length === 0">
        <option v-for="item in sites" :key="item.id" :value="item.id">{{ item.name }}</option>
      </select>
    </label>

    <label>
      Du
      <input v-model="from" type="date" :min="dataRange?.from" :max="filters.to || dataRange?.to" />
    </label>

    <label>
      Au
      <input v-model="to" type="date" :min="filters.from || dataRange?.from" :max="dataRange?.to" />
    </label>

    <div class="granularity" role="group" aria-label="Granularité">
      <button type="button" :aria-pressed="filters.granularity === 'heure'" @click="emit('changeGranularity', 'heure')">
        Heure
      </button>
      <button type="button" :aria-pressed="filters.granularity === 'jour'" @click="emit('changeGranularity', 'jour')">
        Jour
      </button>
    </div>
  </section>
</template>
