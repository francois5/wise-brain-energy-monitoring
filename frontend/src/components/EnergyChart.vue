<!-- Onglet Énergie : soutiré (vers le haut) et injecté (vers le bas), en kWh. Sans état. -->
<script setup lang="ts">
import { computed } from 'vue';
import type { SeriesPoint } from '../api';
import { buildEnergyChartOption } from '../charts/chartOptions';
import { VChart } from '../charts/echarts';

const props = defineProps<{ points: SeriesPoint[]; labels: string[] }>();
const option = computed(() => buildEnergyChartOption(props.points, props.labels));
</script>

<template>
  <figure class="chart">
    <VChart class="chart__canvas" :option="option" autoresize aria-label="Énergie soutirée et injectée, en kWh" />
    <figcaption>
      Énergie <strong>soutirée</strong> (vers le haut) et <strong>injectée</strong> (vers le bas), en kWh.
      Zone grisée : pas de données.
    </figcaption>
  </figure>
</template>
