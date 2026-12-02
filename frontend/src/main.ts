import '@fontsource/raleway/400.css'; // police Raleway auto-hébergée (aucun appel à Google Fonts)
import '@fontsource/raleway/600.css';
import '@fontsource/raleway/700.css';
import './styles/base.css';
import { createPinia } from 'pinia';
import { createApp } from 'vue';
import App from './App.vue';

createApp(App)
  .use(createPinia()) // l'état global (voir stores/consumptionStore.ts)
  .mount('#app');
