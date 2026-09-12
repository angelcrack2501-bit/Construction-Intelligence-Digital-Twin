/**
 * Shared scheduling engine — a simplified single-predecessor CPM chain.
 *
 * This is used in TWO places that must never disagree: (1) prisma/seed.ts
 * uses it to derive "actual" progress from a hand-authored delay on one
 * activity, letting a delay cascade realistically to its successors instead
 * of being hand-typed per activity; (2) the What-If simulation engine
 * (src/lib/twin/simulation.ts) uses the exact same functions to recompute a
 * hypothetical schedule. Sharing the math means a simulated "baseline"
 * always matches the real seeded numbers instead of drifting from them.
 */

export interface ScheduleActivity {
  id: string;
  plannedStartDay: number;
  plannedDurationDays: number;
  predecessorActivityId: string | null;
  /** Independent schedule slip applied to THIS activity's own start (e.g. a late delivery). Can be negative (started early). */
  delayDays: number;
}

export function plannedEndDay(a: Pick<ScheduleActivity, "plannedStartDay" | "plannedDurationDays">): number {
  return a.plannedStartDay + a.plannedDurationDays;
}

export function plannedProgressAtDay(a: Pick<ScheduleActivity, "plannedStartDay" | "plannedDurationDays">, day: number): number {
  const end = plannedEndDay(a);
  if (day < a.plannedStartDay) return 0;
  if (day >= end) return 100;
  return ((day - a.plannedStartDay) / a.plannedDurationDays) * 100;
}

/** Actual start = the later of (own planned start + own slip) and (predecessor's actual finish). */
export function actualStartDay(activity: ScheduleActivity, byId: Map<string, ScheduleActivity>): number {
  const ownEarliest = activity.plannedStartDay + activity.delayDays;
  if (!activity.predecessorActivityId) return ownEarliest;
  const predecessor = byId.get(activity.predecessorActivityId);
  if (!predecessor) return ownEarliest;
  return Math.max(ownEarliest, actualEndDay(predecessor, byId));
}

export function actualEndDay(activity: ScheduleActivity, byId: Map<string, ScheduleActivity>): number {
  return actualStartDay(activity, byId) + activity.plannedDurationDays;
}

export function actualProgressAtDay(activity: ScheduleActivity, byId: Map<string, ScheduleActivity>, day: number): number {
  const start = actualStartDay(activity, byId);
  const end = start + activity.plannedDurationDays;
  if (day < start) return 0;
  if (day >= end) return 100;
  return ((day - start) / activity.plannedDurationDays) * 100;
}

/** Schedule slip observed so far: how many days later this activity actually started vs. planned. */
export function scheduleSlipDays(activity: ScheduleActivity, byId: Map<string, ScheduleActivity>): number {
  return actualStartDay(activity, byId) - activity.plannedStartDay;
}

export function deriveStatus(plannedPct: number, actualPct: number, day: number, start: number): "NOT_STARTED" | "IN_PROGRESS" | "COMPLETED" | "DELAYED" {
  if (actualPct >= 100) return "COMPLETED";
  if (actualPct <= 0 && day < start) return "NOT_STARTED";
  if (actualPct < plannedPct - 3) return "DELAYED";
  return "IN_PROGRESS";
}

/**
 * Slices a tower-wide activity's schedule into an even per-floor sub-schedule
 * (floor 0 goes first), modeling bottom-up construction sequencing. The
 * whole activity's schedule slip (actual vs. planned start) is carried
 * through unchanged — a floor doesn't have its own independent delay, it
 * just inherits the parent activity's.
 */
export function floorSlice(
  activity: Pick<ScheduleActivity, "plannedStartDay" | "plannedDurationDays">,
  floorIndex0Based: number,
  floorsCount: number,
): { plannedStartDay: number; plannedDurationDays: number } {
  const perFloorDuration = activity.plannedDurationDays / floorsCount;
  return {
    plannedStartDay: activity.plannedStartDay + floorIndex0Based * perFloorDuration,
    plannedDurationDays: perFloorDuration,
  };
}

export function progressAtDay(start: number, duration: number, day: number): number {
  const end = start + duration;
  if (day < start) return 0;
  if (day >= end) return 100;
  return ((day - start) / duration) * 100;
}
