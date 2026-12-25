// The "Filmed at" question, shared by both pages. Nothing is assumed: until a person chooses, the file's own rate stands.
import { looksSlowed, type Scan } from './slowed';
import type { RateFrom, Timing } from './timing';
export type Rate = { captureFps: number; rateFrom: Exclude<RateFrom, 'file'> } | null; // null = as the file says
/** Fills `box` (a fieldset) and shows it when the file could already be slowed. Returns a way to add what the video itself shows. */
export function askFilmedAt(box: HTMLElement, t: Timing, pick: (r: Rate) => void) {
  box.hidden = !looksSlowed(t); const fps = Math.round(t.medianFps);
  box.innerHTML = `<legend>Filmed at</legend><label><input type="radio" name="fps" value="file" checked> As the file says (${fps})</label><label><input type="radio" name="fps" value="120"> 120</label><label><input type="radio" name="fps" value="240"> 240</label><label><input type="radio" name="fps" value="other"> Other <input type="number" name="fpsOther" min="1" max="2000" step="any" inputmode="decimal" aria-label="Frames per second it was filmed at"></label><span></span>
<p>This file plays ${fps} frames a second. If it was already slowed down, every speed is wrong until you say how fast it was filmed.</p><p role="status"></p>`;
  const other = box.querySelector<HTMLInputElement>('input[name=fpsOther]')!, note = box.querySelector<HTMLElement>('[role=status]')!, extra = box.querySelector('span')!; let found = 0;
  const read = () => { const v = box.querySelector<HTMLInputElement>('input[name=fps]:checked')!.value, n = v === 'other' ? other.valueAsNumber : +v; if (v === 'file') pick(null); else if (v === 'video') pick({ captureFps: found, rateFrom: 'video' }); else if (n > 0) pick({ captureFps: n, rateFrom: 'stated' }); else other.focus(); };
  box.onchange = e => { if (e.target === other) box.querySelector<HTMLInputElement>('input[value=other]')!.checked = true; read(); };
  return {
    say: (s: string) => { note.textContent = s; },
    found: (s: Scan) => {
      const r = s.repeats, w = s.slowdown; if (r.newFps === null) { note.textContent = `Could not tell whether pictures are repeated: ${r.reason}.`; return; }
      const seen = r.kind === 'repeats' ? `Some pictures are repeats: only ${r.newFps.toFixed(1)} a second are new. ` : '';
      if (w.slowdown === null || !s.fps) { note.textContent = `${seen}The video does not show how much it was slowed (${w.slowdown === null ? w.reason : 'unclear'}).`; return; }
      found = s.fps; extra.innerHTML = `<label><input type="radio" name="fps" value="video"> Worked out from this video (${found.toFixed(1)})</label>`;
      note.textContent = `${seen}The swing is also shown at full speed. The slow part is ${w.slowdown.toFixed(2)} times slower (${w.pairs} pictures matched), so it looks filmed at ${found.toFixed(1)} ± ${Math.max(0.1, 2 * s.fpsSd!).toFixed(1)} fps, if the full-speed part plays at real speed.`;
    },
  };
}
/** One line for results that rest on a rate nobody measured; empty when the file's own times were used. */
export const rateNote = (t: Timing) => t.refused ? `Ball speed is not shown: ${t.refused}.` : t.rateFrom === 'stated' ? `Speeds and distances rest on the ${+t.captureFps.toFixed(2)} fps you gave. That rate was not measured.` : t.rateFrom === 'video' ? `Speeds and distances rest on ${t.captureFps.toFixed(1)} fps, worked out from the full-speed part of this video.` : '';
