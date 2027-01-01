import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The supplied clips: scripts/frames.mjs reads them, visitors never load them, so they are left out of the finished site
const NOT_ON_SITE = ['clip', 'clips'];
let out = 'dist';
const leaner = { name: 'leaner', apply: 'build', configResolved: (c) => { out = path.resolve(c.root, c.build.outDir); }, closeBundle: () => NOT_ON_SITE.forEach((d) => fs.rmSync(path.join(out, d), { recursive: true, force: true })) };

export default defineConfig({
  base: './', // works at a domain root or in any sub-folder
  plugins: [react(), leaner],
  server: { watch: { ignored: ['**/render/**', '**/shots/**', '**/dist/**'] } },
  build: { target: 'es2020', cssCodeSplit: false },
});
