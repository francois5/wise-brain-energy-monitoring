<!-- Les onglets Énergie / Finance. Sans état : il affiche l'onglet actif et émet le choix. -->
<script setup lang="ts">
defineProps<{ activeTab: 'energie' | 'finance' }>();
const emit = defineEmits<{ select: [tab: 'energie' | 'finance'] }>();

const tabs = [
  { id: 'energie', label: 'Énergie' },
  { id: 'finance', label: 'Finance' },
] as const; // TS : `as const` garde 'energie' et 'finance' comme valeurs exactes
</script>

<template>
  <div class="view-tabs" role="tablist" aria-label="Vue">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      type="button"
      role="tab"
      class="view-tabs__tab"
      :aria-selected="tab.id === activeTab"
      @click="emit('select', tab.id)"
    >
      {{ tab.label }}
    </button>
  </div>
</template>

<style scoped>
.view-tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--wise-light-green);
  margin: 16px 0;
}
.view-tabs__tab {
  border: none;
  background: none;
  padding: 10px 18px;
  font: inherit;
  font-weight: 600;
  color: var(--wise-deep-green);
  border-bottom: 3px solid transparent;
  cursor: pointer;
}
.view-tabs__tab[aria-selected='true'] {
  border-bottom-color: var(--wise-gold);
}
</style>
