<!-- Onglet Finance : coût et valeur de l'injection (€), prix moyen du marché (€/MWh). Sans état. -->
<script setup lang="ts">
import { computed } from 'vue';
import type { SeriesPoint } from '../api';
import { buildFinanceChartOption } from '../charts/chartOptions';
import { VChart } from '../charts/echarts';

const props = defineProps<{ points: SeriesPoint[]; labels: string[] }>();
const option = computed(() => buildFinanceChartOption(props.points, props.labels));
</script>

<template>
  <figure class="chart">
    <VChart class="chart__canvas" :option="option" autoresize aria-label="Coût du soutirage, valeur de l'injection et prix du marché" />
    <figcaption>
      <strong>Coût du soutirage</strong> et <strong>valeur de l'injection</strong> en € (axe de gauche, valeurs négatives
      comprises) ; <strong>prix moyen du marché</strong> en €/MWh (axe de droite, pointillés).
    </figcaption>
  </figure>
</template>
