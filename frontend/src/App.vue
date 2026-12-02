<!-- TS : lang="ts" autorise la syntaxe TypeScript dans ce bloc ; du JavaScript normal y reste valable. -->
<script setup lang="ts">
import { onMounted, ref } from 'vue';

// Squelette : on vérifie seulement que la page joint l'API à travers le proxy.
const apiStatus = ref('…');

onMounted(async () => {
  try {
    const response = await fetch('/api/health');
    const body = await response.json();
    apiStatus.value = body.status;
  } catch {
    apiStatus.value = 'injoignable';
  }
});
</script>

<template>
  <main>
    <h1>Suivi de consommation</h1>
    <p>API : {{ apiStatus }}</p>
  </main>
</template>
