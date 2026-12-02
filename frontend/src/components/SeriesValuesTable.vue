<!--
  Le tableau des valeurs, repliable : chaque seau et le total, avec la complétude.
  Pratique pour lire un chiffre précis, et accessible. Sans état.
-->
<script setup lang="ts">
import type { SeriesPoint } from '../api';
import { formatCoverageShort, formatNumber, isComplete } from '../format';

defineProps<{ points: SeriesPoint[]; totals: SeriesPoint; labels: string[] }>();
</script>

<template>
  <details class="values-table">
    <summary>Voir le tableau des valeurs</summary>
    <table>
      <thead>
        <tr>
          <th scope="col">Période</th>
          <th scope="col">Soutiré (kWh)</th>
          <th scope="col">Injecté (kWh)</th>
          <th scope="col">Coût du soutirage (€)</th>
          <th scope="col">Valeur de l'injection (€)</th>
          <th scope="col">Prix moyen du marché (€/MWh)</th>
          <th scope="col">Quarts d'heure mesurés</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(point, index) in points" :key="point.start" :class="{ 'values-table__row--incomplete': !isComplete(point.coverage) }">
          <th scope="row">{{ labels[index] }}</th>
          <td>{{ formatNumber(point.withdrawnKwh) }}</td>
          <td>{{ formatNumber(point.injectedKwh) }}</td>
          <td>{{ formatNumber(point.withdrawalCostEur) }}</td>
          <td>{{ formatNumber(point.injectionValueEur) }}</td>
          <td>{{ formatNumber(point.avgMarketPriceEurPerMwh) }}</td>
          <td class="values-table__coverage">{{ formatCoverageShort(point.coverage) }}</td>
        </tr>
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">Total</th>
          <td>{{ formatNumber(totals.withdrawnKwh) }}</td>
          <td>{{ formatNumber(totals.injectedKwh) }}</td>
          <td>{{ formatNumber(totals.withdrawalCostEur) }}</td>
          <td>{{ formatNumber(totals.injectionValueEur) }}</td>
          <td>{{ formatNumber(totals.avgMarketPriceEurPerMwh) }}</td>
          <td class="values-table__coverage">{{ formatCoverageShort(totals.coverage) }}</td>
        </tr>
      </tfoot>
    </table>
  </details>
</template>

<style scoped>
.values-table {
  margin-top: 16px;
}
summary {
  cursor: pointer;
  font-weight: 600;
  padding: 8px 0;
}
table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 6px 10px;
  border-bottom: 1px solid var(--grid);
  white-space: nowrap;
}
td {
  text-align: right;
}
thead th {
  text-align: right;
  font-size: 0.8rem;
}
thead th:first-child,
tbody th,
tfoot th {
  text-align: left;
}
.values-table__coverage {
  text-align: left;
  color: var(--wise-sage);
}
.values-table__row--incomplete {
  background: var(--warning-background);
}
tfoot {
  font-weight: 700;
}
</style>
