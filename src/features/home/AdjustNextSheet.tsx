import { useEffect, useState } from 'react';
import { TrapFocus } from '../../components/TrapFocus';
import { workoutRepo, type PlanDraft } from '../../db/repositories';
import { SET_TYPES, fieldsFor, inUnit, workingWeightFollowers } from '../../domain/logging';
import type { NextAdjustment, SetAdjust } from '../../domain/nextUp';
import type { RoutineExercise, SetType, WeightUnit } from '../../domain/types';

interface Row {
  type: SetType;
  weight: string;
  reps: string;
  /** As planned, for "changed?" checks. */
  plannedWeight: string;
  plannedReps: string;
}

const str = (n: number | undefined) => (n === undefined ? '' : String(Math.round(n * 100) / 100));
const num = (s: string): number | undefined => {
  const t = s.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

/**
 * Change the weights and reps of the next workout without starting it. Saved as a one-time adjustment
 * (applied when that workout starts, then cleared); the routine or program is not changed.
 */
export function AdjustNextSheet({ adjustKey, exercises, unit, onClose }: { adjustKey: string; exercises: RoutineExercise[]; unit: WeightUnit; onClose: (changed: boolean) => void }) {
  const [plans, setPlans] = useState<PlanDraft[]>([]);
  const [rows, setRows] = useState<Record<string, Row[]>>({});
  const [planned, setPlanned] = useState<PlanDraft[]>([]);

  useEffect(() => {
    void Promise.all([workoutRepo.planDrafts(exercises, unit, adjustKey), workoutRepo.planDrafts(exercises, unit)]).then(([withAdj, asPlanned]) => {
      setPlans(withAdj);
      setPlanned(asPlanned);
      const r: Record<string, Row[]> = {};
      for (const p of withAdj) {
        const base = asPlanned.find((x) => x.slot === p.slot);
        r[p.slot] = p.drafts.map((d, i) => {
          const b = base?.drafts[i];
          return {
            type: d.type,
            weight: str(inUnit(d, unit).weight),
            reps: str(d.reps),
            plannedWeight: str(b ? inUnit(b, unit).weight : undefined),
            plannedReps: str(b?.reps),
          };
        });
      }
      setRows(r);
    });
  }, [adjustKey, exercises, unit]);

  const setField = (slot: string, i: number, field: 'weight' | 'reps', value: string) =>
    setRows((cur) => {
      const list = [...(cur[slot] ?? [])];
      list[i] = { ...list[i]!, [field]: value };
      // Same rule as logging: the first working weight sets every working set.
      if (field === 'weight') {
        const ids = workingWeightFollowers(list.map((x, k) => ({ id: String(k), type: x.type })), String(i));
        for (const id of ids) list[Number(id)] = { ...list[Number(id)]!, weight: value };
      }
      return { ...cur, [slot]: list };
    });

  const save = async () => {
    const sets: NextAdjustment['sets'] = {};
    let any = false;
    for (const [slot, list] of Object.entries(rows)) {
      sets[slot] = list.map((x): SetAdjust | null => {
        const a: SetAdjust = {};
        const w = num(x.weight);
        const r = num(x.reps);
        if (x.weight !== x.plannedWeight && w !== undefined) Object.assign(a, { weight: w, unit });
        if (x.reps !== x.plannedReps && r !== undefined) a.reps = Math.round(r);
        if (a.weight === undefined && a.reps === undefined) return null;
        any = true;
        return a;
      });
    }
    if (any) await workoutRepo.setNextAdjustment({ key: adjustKey, sets });
    else await workoutRepo.clearNextAdjustment();
    onClose(true);
  };

  const reset = async () => {
    await workoutRepo.clearNextAdjustment();
    onClose(true);
  };

  const field = 'num min-h-tap w-full rounded-card border border-line bg-bg px-2 text-center text-base text-fg';
  return (
    <TrapFocus role="dialog" aria-modal="true" aria-label="Adjust next workout" className="fixed inset-0 z-50 flex items-end bg-black/60">
      <div className="pb-safe flex max-h-[90%] w-full flex-col rounded-t-card border-t border-line bg-surface">
        <div className="flex items-center justify-between px-4 pt-4">
          <h2 className="text-2xl uppercase">Adjust next workout</h2>
          <button type="button" onClick={() => onClose(false)} className="min-h-tap min-w-tap text-sm text-muted">Close</button>
        </div>
        <p className="px-4 text-xs text-muted">Used once, when you start this workout. Your routine or program stays as it is. Typing the first working weight fills the other working sets.</p>
        <div className="flex-1 overflow-y-auto px-4 py-2">
          {plans.map((p) => {
            const f = fieldsFor(p.loadModel);
            const list = rows[p.slot] ?? [];
            if (!f.includes('weight') && !f.includes('reps')) {
              return (
                <section key={p.slot} className="border-b border-line py-2">
                  <h3 className="text-base">{p.name}</h3>
                  <p className="text-xs text-muted">Time and distance are set when you log.</p>
                </section>
              );
            }
            let n = 0;
            return (
              <section key={p.slot} className="border-b border-line py-2">
                <h3 className="pb-1 text-base">{p.name}</h3>
                <div className="flex gap-2 pb-1 text-xs uppercase text-muted">
                  <span className="w-8 text-center">Set</span>
                  {f.includes('weight') && <span className="flex-1 text-center">{unit}</span>}
                  {f.includes('reps') && <span className="flex-1 text-center">Reps</span>}
                </div>
                {list.map((x, i) => {
                  const label = SET_TYPES.find((t) => t.type === x.type)?.short || String(++n);
                  return (
                    <div key={i} className="flex items-center gap-2 py-0.5">
                      <span className="num w-8 text-center text-lg text-muted">{label}</span>
                      {f.includes('weight') && (
                        <input aria-label={`${p.name} set ${i + 1} weight`} inputMode="decimal" className={field} value={x.weight} placeholder="—" onChange={(e) => setField(p.slot, i, 'weight', e.target.value)} />
                      )}
                      {f.includes('reps') && (
                        <input aria-label={`${p.name} set ${i + 1} reps`} inputMode="numeric" className={field} value={x.reps} placeholder="—" onChange={(e) => setField(p.slot, i, 'reps', e.target.value)} />
                      )}
                    </div>
                  );
                })}
              </section>
            );
          })}
          {!plans.length && planned.length === 0 && <p className="py-4 text-sm text-muted">Loading…</p>}
        </div>
        <div className="flex gap-2 px-4 pb-4 pt-2">
          <button type="button" onClick={() => void reset()} className="min-h-tap flex-1 rounded-card border border-line text-sm text-muted">Reset to plan</button>
          <button type="button" onClick={() => void save()} className="num min-h-tap flex-[2] rounded-card bg-accent text-xl font-semibold uppercase tracking-wider text-accent-fg">Save</button>
        </div>
      </div>
    </TrapFocus>
  );
}
