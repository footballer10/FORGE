import type { ID, Routine, RoutineExercise, Workout } from './types';
import { nextSession, weekLabel, type ProgramTree } from './program';

export interface NextUp {
  kind: 'program' | 'routine';
  /** Planned session id (program) or routine id. */
  id: ID;
  name: string;
  /** Where it comes from, e.g. "Hypertrophy block · Week 2". */
  source: string;
  exercises: RoutineExercise[];
}

/**
 * What to train next. The newest active program that still has an open session wins (first session
 * in plan order that is neither done nor skipped). Otherwise the routine of the most recent
 * finished workout, when it still exists. Otherwise nothing.
 */
export function pickNextUp(input: {
  trees: readonly ProgramTree[];
  routines: readonly Routine[];
  workouts: readonly Pick<Workout, 'routineId' | 'startedAt' | 'endedAt' | 'deletedAt'>[];
}): NextUp | undefined {
  const active = input.trees
    .filter((t) => t.program.status === 'active' && !t.program.deletedAt)
    .sort((a, b) => b.program.updatedAt.localeCompare(a.program.updatedAt));
  for (const tree of active) {
    const n = nextSession(tree);
    if (n) {
      return {
        kind: 'program',
        id: n.session.id,
        name: n.session.name,
        source: `${tree.program.name} · ${weekLabel(n.week)}`,
        exercises: n.session.exercises,
      };
    }
  }
  const last = input.workouts
    .filter((w) => w.endedAt && !w.deletedAt && w.routineId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  const routine = last && input.routines.find((r) => r.id === last.routineId && !r.deletedAt);
  return routine ? { kind: 'routine', id: routine.id, name: routine.name, source: 'Last routine', exercises: routine.exercises } : undefined;
}

export interface PreviewLine {
  exerciseId: ID;
  name: string;
  /** e.g. "3 × 8 @ 140 lb"; weight omitted when none is known. */
  summary: string;
}

/** "3 × 8 @ 140 lb" from working sets; falls back to "3 sets" when reps differ. */
export function summarizeSets(sets: readonly { type: string; weight?: number; reps?: number; unit: string }[]): string {
  const work = sets.filter((s) => s.type !== 'warmup');
  if (work.length === 0) return 'warm-up only';
  const reps = new Set(work.map((s) => s.reps));
  const weights = new Set(work.map((s) => s.weight));
  const count = reps.size === 1 && work[0]?.reps !== undefined ? `${work.length} × ${work[0].reps}` : `${work.length} sets`;
  const heaviest = Math.max(...work.map((s) => s.weight ?? 0));
  if (heaviest <= 0) return count;
  return `${count} @ ${weights.size === 1 ? '' : 'up to '}${Math.round(heaviest * 100) / 100} ${work[0]?.unit ?? ''}`.trim();
}

/** One set's numbers typed on Home before the workout starts. */
export interface SetAdjust {
  weight?: number;
  unit?: 'lb' | 'kg';
  reps?: number;
}

/**
 * Changes for the next workout, made without starting it. Used once: applied when that routine or
 * planned session is next started, then cleared. The routine or program itself is not changed.
 */
export interface NextAdjustment {
  /** `program:<plannedSessionId>` or `routine:<routineId>`. */
  key: string;
  /** Per exercise slot (`adjustExerciseKey`), per set index. */
  sets: Record<ID, (SetAdjust | null)[]>;
}

/** Routine exercises have no id: a slot is its order plus exercise. */
export const adjustExerciseKey = (re: Pick<RoutineExercise, 'order' | 'exerciseId'>): string => `${re.order}:${re.exerciseId}`;

export const adjustKey = (plan: { plannedSessionId?: ID; routineId?: ID }): string | undefined =>
  plan.plannedSessionId ? `program:${plan.plannedSessionId}` : plan.routineId ? `routine:${plan.routineId}` : undefined;

/** Drafts with the typed numbers laid over them (by set index). Untouched sets stay as planned. */
export function applyAdjust<D extends { weight?: number; unit: 'lb' | 'kg'; reps?: number }>(drafts: D[], adj: readonly (SetAdjust | null)[] | undefined): D[] {
  if (!adj) return drafts;
  return drafts.map((d, i) => {
    const a = adj[i];
    if (!a) return d;
    return {
      ...d,
      ...(a.weight !== undefined ? { weight: a.weight, unit: a.unit ?? d.unit } : {}),
      ...(a.reps !== undefined ? { reps: a.reps } : {}),
    };
  });
}
