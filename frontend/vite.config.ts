import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config'; // la config de Vite, plus la section `test` de Vitest

export default defineConfig({
  plugins: [vue()],
  server: {
    // En développement, Vite transmet /api au backend local : le navigateur ne voit
    // qu'une seule origine, comme en production où nginx joue ce rôle.
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
  test: {
    environment: 'happy-dom', // un faux navigateur (window, URL, history) pour les tests
  },
});
