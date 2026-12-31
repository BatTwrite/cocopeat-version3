import { defineConfig } from 'vite';
// Serves the offline render page only. Never part of the website build.
export default defineConfig({ root: new URL('.', import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1').replace(/%20/g, ' '), server: { port: 5199, strictPort: true, hmr: false, fs: { strict: false } }, optimizeDeps: { include: ['three'] } });
