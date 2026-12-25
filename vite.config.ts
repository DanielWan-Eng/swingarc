import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
// `npm run dev`   = this computer (http://localhost is allowed to decode video).
// `npm run phone` = https on your Wi-Fi, because Safari only decodes video on a secure page.
export default defineConfig(({ mode }) => ({
  root: 'web', base: './',
  plugins: [react(), tailwindcss(), ...(mode === 'phone' ? [basicSsl()] : [])],
  resolve: { alias: { '@': fileURLToPath(new URL('./web', import.meta.url)) } },
  server: { port: 5199, strictPort: true },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2023', chunkSizeWarningLimit: 900 },
  worker: { format: 'es' as const },
}));
