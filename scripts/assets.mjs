// Copies the body tracker's program files out of the installed package, so they are served from our own site and never go stale.
import { copyFileSync, mkdirSync } from 'node:fs';
const from = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url), to = new URL('../web/public/mediapipe/', import.meta.url);
mkdirSync(to, { recursive: true }); for (const f of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) copyFileSync(new URL(f, from), new URL(f, to));
