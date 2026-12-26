import { useState } from 'react';
import type { Metric } from '../../engine/analysis';
import type { Club } from '../../engine/quality/clubs';
import type { Units } from './numbers';
export const MAIN = ['clubSpeed', 'ballSpeed', 'launchAngle', 'carry'] as const;
export interface Saved { id: string; when: string; club: Club; metrics: Record<(typeof MAIN)[number], Metric> }
export interface Prefs { units: Units; club: Club; handedness: 'right' | 'left'; heightCm: number | null; tempC: number | null; altitudeM: number | null; spin: Partial<Record<Club, number>>; body: boolean; view: 'face_on' | 'down_the_line'; lens: 'ultrawide' | 'main' | 'tele2x' }
const FIRST: Prefs = { units: 'imperial', club: 'driver', handedness: 'right', heightCm: null, tempC: null, altitudeM: null, spin: {}, body: true, view: 'face_on', lens: 'main' };
const get = <T,>(key: string, or: T): T => { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : or; } catch { return or; } };
const set = (key: string, v: unknown) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private browsing: nothing is kept */ } };
/** Numbers only. The videos themselves are never stored. */
export const savedShots = () => get<Saved[]>('swingarc.shots', []);
export const saveShot = (s: Saved) => set('swingarc.shots', [s, ...savedShots()].slice(0, 60));
export const forgetShots = () => set('swingarc.shots', []);
export function usePrefs() {
  const [prefs, put] = useState<Prefs>(() => ({ ...FIRST, ...get('swingarc.prefs', {}) }));
  return [prefs, (change: Partial<Prefs>) => put(p => { const n = { ...p, ...change }; set('swingarc.prefs', n); return n; })] as const;
}
