<!--
  La complétude : de quoi sont faits les chiffres affichés. « Inconnu ≠ zéro » : un trou, une
  erreur ou un prix manquant se voient ici au lieu de fausser les chiffres en silence. Sans état.
-->
<script setup lang="ts">
import { computed } from 'vue';
import type { Coverage } from '../api';
import { formatCoverage, isComplete } from '../format';

const props = defineProps<{ coverage: Coverage }>();
const complete = computed(() => isComplete(props.coverage));
</script>

<template>
  <p class="completeness" :class="{ 'completeness--incomplete': !complete }" role="status">
    <strong>{{ complete ? 'Données complètes' : 'Données incomplètes' }}</strong> · {{ formatCoverage(coverage) }}.
    <span v-if="!complete">
      Les estimés sont comptés ; les quarts d'heure en erreur ou sans donnée ne le sont pas ; ceux sans prix ne sont pas
      valorisés en euros.
    </span>
  </p>
</template>

<style scoped>
.completeness {
  margin: 12px 0;
  padding: 8px 12px;
  border-left: 4px solid var(--wise-light-green);
  background: var(--card);
  border-radius: 4px;
  font-size: 0.9rem;
}
.completeness--incomplete {
  border-left-color: var(--wise-gold);
  background: var(--warning-background);
}
</style>
