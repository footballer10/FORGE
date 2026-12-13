import { convertWeight, metresTo, type DistanceUnit } from './units';
import type { LoadModel, SetEntry, SetType, WeightUnit } from './types';

export type SetField = 'weight' | 'reps' | 'durationSec' | 'distanceM';

/** Which inputs a set row shows for an exercise's load model. */
export function fieldsFor(loadModel: LoadModel): SetField[] {
  switch (loadModel) {
    case 'timeDistance':
      return ['durationSec', 'distanceM'];
    case 'repsOnly':
      return ['reps'];
    default:
      return ['weight', 'reps'];
  }
}

export const SET_TYPES: { type: SetType; label: string; short: string }[] = [
  { type: 'working', label: 'Working', short: '' },
  { type: 'warmup', label: 'Warm-up', short: 'W' },
  { type: 'drop', label: 'Drop set', short: 'D' },
  { type: 'failure', label: 'To failure', short: 'F' },
  { type: 'amrap', label: 'AMRAP', short: 'A' },
];

type DraftSource = Pick<SetEntry, 'type' | 'weight' | 'reps' | 'durationSec' | 'distanceM'>;
export type SetDraft = Partial<DraftSource> & { type: SetType };

/** Sets for a newly added exercise: the structure of the last session, else one empty working set. */
export function prefillDrafts(last: DraftSource[]): SetDraft[] {
  if (last.length === 0) return [{ type: 'working' }];
  return last.map((s) => ({
    type: s.type,
    ...(s.weight !== undefined ? { weight: s.weight } : {}),
    ...(s.reps !== undefined ? { reps: s.reps } : {}),
    ...(s.durationSec !== undefined ? { durationSec: s.durationSec } : {}),
    ...(s.distanceM !== undefined ? { distanceM: s.distanceM } : {}),
  }));
}

/** A set can be ticked off once its defining value exists (reps, or duration/distance). */
export function canComplete(set: Pick<SetEntry, 'reps' | 'durationSec' | 'distanceM'>, loadModel: LoadModel): boolean {
  if (loadModel === 'timeDistance') return set.durationSec !== undefined || set.distanceM !== undefined;
  return set.reps !== undefined && set.reps > 0;
}

export function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

const num = (n: number) => String(Math.round(n * 100) / 100);

/** Compact text for a set: "135 × 5", "× 8", "1:30 · 400 m". */
export function formatSet(set: DraftSource, loadModel: LoadModel, unit: WeightUnit, dist: DistanceUnit = 'm'): string {
  switch (fieldsFor(loadModel).join()) {
    case 'durationSec,distanceM': {
      const parts = [set.durationSec !== undefined ? formatDuration(set.durationSec) : '', set.distanceM !== undefined ? `${num(Math.round(metresTo(set.distanceM, dist) * 10) / 10)} ${dist}` : ''];
      return parts.filter(Boolean).join(' · ') || '—';
    }
    case 'reps':
      return `× ${set.reps ?? '—'}`;
    default:
      return `${set.weight !== undefined ? `${num(set.weight)} ${unit}` : '—'} × ${set.reps ?? '—'}`;
  }
}

/**
 * A set shown in `unit`: the weight is converted (2 decimals) for display only. Stored sets keep the unit they
 * were logged in; editing a shown weight writes it back in `unit` (see the logging screen).
 */
export function inUnit<T extends { weight?: number; unit: WeightUnit }>(set: T, unit: WeightUnit): T {
  if (set.unit === unit || set.weight === undefined) return set;
  return { ...set, weight: Math.round(convertWeight(set.weight, set.unit, unit) * 100) / 100, unit };
}

/** Workout length in whole minutes. */
export function durationMinutes(startedAt: string, endedAt: string): number {
  return Math.max(0, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000));
}

/** The set a "Suggested" chip fills: the first working set (not a warm-up) that is not done yet. */
export function suggestionTarget<T extends Pick<SetEntry, 'type' | 'completedAt'>>(sets: readonly T[]): T | undefined {
  return sets.find((s) => s.type !== 'warmup' && !s.completedAt);
}

/** Set types that share the working weight (drop sets are meant to be lighter, warm-ups ramp up). */
const FOLLOWS_WORK_WEIGHT: readonly SetType[] = ['working', 'amrap', 'failure'];

/**
 * Typing the weight of the FIRST working set before any working set is done changes the working weight:
 * the other unfinished working sets of that exercise take it too. Returns the ids to update (not the edited set).
 * Once any working set is done, each set is edited on its own.
 */
export function workingWeightFollowers(sets: readonly Pick<SetEntry, 'id' | 'type' | 'completedAt'>[], editedId: string): string[] {
  const work = sets.filter((s) => s.type !== 'warmup');
  const first = work[0];
  if (!first || first.id !== editedId || !FOLLOWS_WORK_WEIGHT.includes(first.type)) return [];
  if (work.some((s) => s.completedAt)) return [];
  return work.filter((s) => s.id !== editedId && FOLLOWS_WORK_WEIGHT.includes(s.type)).map((s) => s.id);
}
