<!--
  L'état de la donnée : à jour, ou provisoire (juste après le démarrage, l'EMS n'a pas encore
  publié les dernières heures : l'écran ne doit pas faire passer des chiffres partiels pour
  définitifs). Sans état.
-->
<script setup lang="ts">
import type { SeriesResponse } from '../api';
import { formatSyncTime } from '../format';

// TS : SeriesResponse['dataStatus'] = le type du champ dataStatus de SeriesResponse
defineProps<{ dataStatus: SeriesResponse['dataStatus'] | null; timeZone: string }>();
</script>

<template>
  <p v-if="dataStatus === null" class="data-status">Synchro en attente…</p>
  <p v-else-if="dataStatus.provisional" class="data-status data-status--provisional" role="status">
    ● Données provisoires : les dernières mesures arrivent encore
  </p>
  <p v-else class="data-status data-status--ok">
    ● Données à jour<span v-if="dataStatus.lastSyncAt"> · synchro {{ formatSyncTime(dataStatus.lastSyncAt, timeZone) }}</span>
  </p>
</template>

<style scoped>
.data-status {
  margin: 0;
  font-size: 0.85rem;
  font-weight: 600;
}
.data-status--ok {
  color: var(--wise-light-green);
}
.data-status--provisional {
  color: var(--wise-gold);
}
</style>
