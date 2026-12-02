<!--
  Les 5 chiffres clés de la période. Sans état : il affiche les totaux calculés par l'API.
  Les chiffres de l'onglet actif sont mis en avant.
-->
<script setup lang="ts">
import { computed } from 'vue';
import type { SeriesPoint } from '../api';
import { formatEur, formatEurPerMwh, formatKwh } from '../format';

const props = defineProps<{
  totals: SeriesPoint;
  fees: { withdrawalEurPerMwh: number; injectionEurPerMwh: number };
  activeTab: 'energie' | 'finance';
}>();

const isNegative = (value: number | null) => value !== null && value < 0;

const figures = computed(() => [
  { label: 'Soutiré', value: formatKwh(props.totals.withdrawnKwh), tab: 'energie', hint: '' },
  { label: 'Injecté', value: formatKwh(props.totals.injectedKwh), tab: 'energie', hint: '' },
  {
    label: 'Coût du soutirage',
    value: formatEur(props.totals.withdrawalCostEur),
    tab: 'finance',
    hint: isNegative(props.totals.withdrawalCostEur)
      ? 'Négatif : soutirer a rapporté (prix du marché très négatif).'
      : `Prix du marché + ${props.fees.withdrawalEurPerMwh} €/MWh`,
  },
  {
    label: "Valeur de l'injection",
    value: formatEur(props.totals.injectionValueEur),
    tab: 'finance',
    hint: isNegative(props.totals.injectionValueEur)
      ? "Négative : injecter a coûté (prix du marché inférieur aux frais d'injection)."
      : `Prix du marché − ${props.fees.injectionEurPerMwh} €/MWh`,
  },
  { label: 'Prix moyen du marché', value: formatEurPerMwh(props.totals.avgMarketPriceEurPerMwh), tab: 'both', hint: 'Moyenne des prix au quart d’heure' },
]);
</script>

<template>
  <dl class="key-figures" aria-label="Chiffres clés de la période">
    <div
      v-for="figure in figures"
      :key="figure.label"
      class="key-figures__item"
      :class="{ 'key-figures__item--active': figure.tab === activeTab || figure.tab === 'both' }"
    >
      <dt>{{ figure.label }}</dt>
      <dd class="key-figures__value">{{ figure.value }}</dd>
      <dd v-if="figure.hint" class="key-figures__hint">{{ figure.hint }}</dd>
    </div>
  </dl>
</template>

<style scoped>
.key-figures {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 12px;
  margin: 0;
}
.key-figures__item {
  background: var(--card);
  border-radius: var(--radius);
  padding: 12px 16px;
  border-top: 4px solid transparent;
  opacity: 0.75;
}
.key-figures__item--active {
  border-top-color: var(--wise-gold);
  opacity: 1;
}
dt {
  font-size: 0.85rem;
  font-weight: 600;
}
.key-figures__value {
  margin: 4px 0 0;
  font-size: 1.5rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.key-figures__hint {
  margin: 4px 0 0;
  font-size: 0.75rem;
  color: var(--wise-sage);
}
</style>
