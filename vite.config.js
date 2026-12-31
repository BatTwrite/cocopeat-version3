import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './', // works at a domain root or in any sub-folder
  plugins: [react()],
  server: { watch: { ignored: ['**/render/**', '**/shots/**'] } },
  build: { target: 'es2020', cssCodeSplit: false },
});
