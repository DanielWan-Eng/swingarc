import type { Jobs } from './worker';
type Say = (text: string, share: number) => void;
let worker: Worker | null = null, next = 0; const open = new Map<number, { ok: (v: never) => void; bad: (e: Error) => void; say?: Say }>();
function start() {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = e => { const { id, text, share, error } = e.data, job = open.get(id); if (!job) return; if (text !== undefined) { job.say?.(text, share); return; } open.delete(id); if (error !== undefined) job.bad(new Error(error)); else job.ok(e.data.ok as never); };
  w.onerror = e => { for (const j of open.values()) j.bad(new Error(e.message || 'The analysis stopped. The phone may be out of memory: close other tabs and try again.')); open.clear(); worker = null; };
  return w;
}
/** Runs one job in the background and gives back its answer. */
export function run<K extends keyof Jobs>(job: K, args: Parameters<Jobs[K]>[0], say?: Say): Promise<Awaited<ReturnType<Jobs[K]>>> {
  worker ??= start(); const id = ++next; return new Promise((ok, bad) => { open.set(id, { ok: ok as (v: never) => void, bad, say }); worker!.postMessage({ id, job, args }); });
}
/** Stops whatever is running and forgets the video. */
export function reset() { worker?.terminate(); worker = null; open.clear(); }
export const canRun = () => typeof VideoDecoder !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
