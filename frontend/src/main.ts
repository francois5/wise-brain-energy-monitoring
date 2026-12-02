import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';

createApp(App)
  .use(createPinia()) // l'état global (voir stores/consumptionStore.ts)
  .mount('#app');
