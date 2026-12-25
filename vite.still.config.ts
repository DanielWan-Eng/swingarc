// The same app on port 5198 without auto-reload, for long checks while files are being edited: npm run still
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';
export default defineConfig(env => mergeConfig(base(env), { cacheDir: '../node_modules/.vite-still', server: { port: 5198, strictPort: true, hmr: false, watch: null } }));
