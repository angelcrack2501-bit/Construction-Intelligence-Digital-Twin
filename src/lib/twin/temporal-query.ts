/**
 * True Temporal / 4D queries — Fase 10. The rest of the twin (queries.ts,
 * rooms.ts, mep.ts) only ever calls schedule.ts's day-granular functions
 * with `month * 30`, because `ElementSnapshot`/`ActivitySnapshot` are
 * precomputed once per month. That's a timeline with 12 fixed points, not a
 * continuous function — see src/lib/twin/temporal.ts's header for the full
 * distinction this file exists to close.
 *
 * The functions below call the SAME schedule.ts engine with an arbitrary
 * `day` instead of a month boundary — no new storage, no new snapshot
 * table, because the math underneath was already day-granular; only the
 * callers were artificially restricted to months. This is a REAL capability
 * upgrade (day/week granularity, not just month), not a new engine: it
 * reuses buildTowerScheduleMap (mep.ts) and schedule.ts unchanged.
 */
import { prisma } from "../prisma";
import { buildTowerScheduleMap } from "./mep";
import { actualProgressAtDay, plannedProgressAtDay, actualStartDay, deriveStatus, floorSlice, scheduleSlipDays, progressAtDay, type ScheduleActivity } from "./schedule";
import type { ProgressStatus } from "./types";

export interface DayState {
  day: number;
  plannedProgressPct: number;
  actualProgressPct: number;
  status: ProgressStatus;
}

function stateAtDay(activity: ScheduleActivity, scheduleMap: Map<string, ScheduleActivity>, day: number): DayState {
  const plannedProgressPct = plannedProgressAtDay(activity, day);
  const actualProgressPct = actualProgressAtDay(activity, scheduleMap, day);
  const start = actualStartDay(activity, scheduleMap);
  return { day, plannedProgressPct, actualProgressPct, status: deriveStatus(plannedProgressPct, actualProgressPct, day, start) };
}

/**
 * A UNIT/COMMON_AREA/STRUCTURAL element's real state at an arbitrary day —
 * not just the 12 precomputed month snapshots. Throws for an element with
 * no linked activity (there's genuinely nothing to compute a day-state
 * from, not a value to guess).
 *
 * UNIT elements are floor-sliced (mirrors prisma/seed.ts's own
 * ElementSnapshot generation exactly: `floorSlice` by the unit's floor
 * level, then the WHOLE activity's cascade slip — from `scheduleSlipDays`
 * — added only to the actual start, never the planned one). Every other
 * element type mirrors its linked activity 1:1, same as seed.ts's
 * non-sliced common-area/structural elements. Getting this distinction
 * wrong silently produces numbers close to, but not equal to, the seeded
 * ElementSnapshot rows — exactly the kind of drift this engine's "never a
 * second source of truth" rule exists to prevent; see temporal-query.test.ts's
 * cross-check against a real seeded snapshot.
 */
export async function getElementStateAtDay(elementId: string, day: number): Promise<DayState> {
  const element = await prisma.element.findUniqueOrThrow({ where: { id: elementId }, include: { floor: { include: { tower: true } } } });
  if (!element.activityId) throw new Error(`Element ${elementId} has no linked activity — no day-level state can be computed for it.`);
  const scheduleMap = await buildTowerScheduleMap(element.towerId);
  const activity = scheduleMap.get(element.activityId);
  if (!activity) throw new Error(`Element ${elementId}'s activity ${element.activityId} was not found in its tower's schedule.`);

  if (element.type === "UNIT") {
    const slice = floorSlice(activity, element.floor.level - 1, element.floor.tower.floorsCount);
    const slip = scheduleSlipDays(activity, scheduleMap);
    const plannedProgressPct = progressAtDay(slice.plannedStartDay, slice.plannedDurationDays, day);
    const actualProgressPct = progressAtDay(slice.plannedStartDay + slip, slice.plannedDurationDays, day);
    const start = slice.plannedStartDay + slip;
    return { day, plannedProgressPct, actualProgressPct, status: deriveStatus(plannedProgressPct, actualProgressPct, day, start) };
  }

  return stateAtDay(activity, scheduleMap, day);
}

/** Every activity's real state at an arbitrary day, for a whole tower — the day-granular equivalent of the month-bucketed ActivitySnapshot rows. */
export async function getTowerActivityStatesAtDay(towerId: string, day: number): Promise<(DayState & { activityId: string; name: string })[]> {
  const activities = await prisma.activity.findMany({ where: { towerId } });
  const scheduleMap = await buildTowerScheduleMap(towerId);
  return activities.map((a) => {
    const activity = scheduleMap.get(a.id)!;
    return { activityId: a.id, name: a.name, ...stateAtDay(activity, scheduleMap, day) };
  });
}

/** Duration-weighted overall progress for a tower at an arbitrary day — the day-granular equivalent of the month-level tower rollup in queries.ts's computeTowerActivityProgress, reusing the exact same weighting rule (each activity contributes proportionally to its own planned duration). */
export async function getTowerProgressAtDay(towerId: string, day: number): Promise<{ plannedProgressPct: number; actualProgressPct: number }> {
  const activities = await prisma.activity.findMany({ where: { towerId } });
  const scheduleMap = await buildTowerScheduleMap(towerId);
  let totalDuration = 0;
  let plannedWeighted = 0;
  let actualWeighted = 0;
  for (const a of activities) {
    const activity = scheduleMap.get(a.id)!;
    const state = stateAtDay(activity, scheduleMap, day);
    totalDuration += a.plannedDurationDays;
    plannedWeighted += state.plannedProgressPct * a.plannedDurationDays;
    actualWeighted += state.actualProgressPct * a.plannedDurationDays;
  }
  if (totalDuration === 0) return { plannedProgressPct: 0, actualProgressPct: 0 };
  return { plannedProgressPct: plannedWeighted / totalDuration, actualProgressPct: actualWeighted / totalDuration };
}

export interface DayStateComparison {
  dayA: DayState;
  dayB: DayState;
  deltaActualProgressPct: number;
  statusChanged: boolean;
}

/** Compares an element's real state between two arbitrary days — "day -> progress -> state -> comparison", the exact chain Fase 10 asks for, computed live rather than by diffing two precomputed snapshots (which would only ever be month boundaries). */
export async function compareElementStateAcrossDays(elementId: string, dayA: number, dayB: number): Promise<DayStateComparison> {
  const [a, b] = await Promise.all([getElementStateAtDay(elementId, dayA), getElementStateAtDay(elementId, dayB)]);
  return { dayA: a, dayB: b, deltaActualProgressPct: b.actualProgressPct - a.actualProgressPct, statusChanged: a.status !== b.status };
}
