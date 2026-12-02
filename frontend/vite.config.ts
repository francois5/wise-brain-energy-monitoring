import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

// En développement, Vite transmet /api au backend local : le navigateur ne voit
// qu'une seule origine, comme en production où nginx joue ce rôle.
export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
    },
  },
});
