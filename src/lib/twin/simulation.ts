/**
 * What-If simulation engine. ALWAYS labeled SIMULATION in the UI — this
 * computes a hypothetical consequence of an extra schedule slip using the
 * same shared schedule engine (schedule.ts) that produced the real seeded
 * baseline, but it is not a prediction: it's a single what-if scenario the
 * user asked for, computed transparently and never written back to the
 * dataset.
 */
import { prisma } from "../prisma";
import { formatProjectDate } from "./time";
import { actualEndDay, actualStartDay, type ScheduleActivity } from "./schedule";

export interface AffectedActivity {
  id: string;
  name: string;
  baselineEndDay: number;
  simulatedEndDay: number;
  deltaDays: number;
}

export interface SimulationResult {
  isSimulation: true;
  towerId: string;
  towerName: string;
  extraDelayDays: number;
  injectedActivity: { id: string; name: string };
  baseline: { projectedCompletionDay: number; projectedCompletionDate: string };
  simulated: { projectedCompletionDay: number; projectedCompletionDate: string };
  affectedActivities: AffectedActivity[];
  estimatedCostImpactCents: number;
  narrative: string;
}

export async function simulateTowerDelay(towerId: string, extraDelayDays: number, month: number): Promise<SimulationResult> {
  const tower = await prisma.tower.findUniqueOrThrow({ where: { id: towerId }, include: { project: true } });
  const activities = await prisma.activity.findMany({ where: { towerId }, include: { snapshots: { where: { month } } } });

  const baselineById = new Map<string, ScheduleActivity>();
  for (const a of activities) {
    baselineById.set(a.id, {
      id: a.id,
      plannedStartDay: a.plannedStartDay,
      plannedDurationDays: a.plannedDurationDays,
      predecessorActivityId: a.predecessorActivityId,
      delayDays: a.independentDelayDays,
    });
  }

  // Injection point: whichever activity is IN_PROGRESS/DELAYED at `month`;
  // otherwise the earliest one that hasn't started yet.
  const inProgress = activities
    .filter((a) => a.snapshots[0] && (a.snapshots[0].status === "IN_PROGRESS" || a.snapshots[0].status === "DELAYED"))
    .sort((a, b) => a.plannedStartDay - b.plannedStartDay)[0];
  const notStarted = activities
    .filter((a) => !a.snapshots[0] || a.snapshots[0].status === "NOT_STARTED")
    .sort((a, b) => a.plannedStartDay - b.plannedStartDay)[0];
  const target = inProgress ?? notStarted ?? activities[activities.length - 1];

  // The extra delay is added on top of the target's CURRENT actual start (which
  // already reflects any cascade from its predecessor), not its raw planned-start
  // slip input — otherwise "delay it 15 more days" could shift the schedule by
  // less than 15 days whenever the predecessor's own cascade already pushed the
  // target later than (plannedStart + its own independent delay).
  const targetBaselineSlip = actualStartDay(baselineById.get(target.id)!, baselineById) - target.plannedStartDay;
  const simulatedById = new Map<string, ScheduleActivity>();
  for (const [id, a] of baselineById) {
    simulatedById.set(id, id === target.id ? { ...a, delayDays: targetBaselineSlip + extraDelayDays } : { ...a });
  }

  // Tower completion = the latest-finishing "leaf" activity (no successor).
  // The schedule branches after Structural Frame into three parallel legs
  // (Facade, Elevators, and MEP Rough-in -> Interior Finishes -> Final
  // Finishes) — completion is whichever leg finishes last, not just any leaf.
  const successorIds = new Set(activities.map((a) => a.predecessorActivityId).filter(Boolean));
  const leaves = activities.filter((a) => !successorIds.has(a.id));

  const baselineCompletionDay = Math.max(...leaves.map((a) => actualEndDay(baselineById.get(a.id)!, baselineById)));
  const simulatedCompletionDay = Math.max(...leaves.map((a) => actualEndDay(simulatedById.get(a.id)!, simulatedById)));

  const affectedActivities: AffectedActivity[] = [];
  for (const a of activities) {
    const baselineEnd = actualEndDay(baselineById.get(a.id)!, baselineById);
    const simulatedEnd = actualEndDay(simulatedById.get(a.id)!, simulatedById);
    if (simulatedEnd !== baselineEnd) {
      affectedActivities.push({ id: a.id, name: a.name, baselineEndDay: baselineEnd, simulatedEndDay: simulatedEnd, deltaDays: simulatedEnd - baselineEnd });
    }
  }
  affectedActivities.sort((a, b) => a.baselineEndDay - b.baselineEndDay);

  // Daily overhead rate derived from the project's own real Overhead cost line, not a made-up constant.
  const overheadLine = await prisma.costLine.findFirst({ where: { projectId: tower.projectId, category: "Overhead", month } });
  const dailyOverheadRateCents = overheadLine ? overheadLine.plannedCents / (month * 30) : 0;
  const completionDelta = simulatedCompletionDay - baselineCompletionDay;
  const estimatedCostImpactCents = Math.round(dailyOverheadRateCents * completionDelta);

  return {
    isSimulation: true,
    towerId,
    towerName: tower.name,
    extraDelayDays,
    injectedActivity: { id: target.id, name: target.name },
    baseline: {
      projectedCompletionDay: baselineCompletionDay,
      projectedCompletionDate: formatProjectDate(tower.project.startDate, baselineCompletionDay),
    },
    simulated: {
      projectedCompletionDay: simulatedCompletionDay,
      projectedCompletionDate: formatProjectDate(tower.project.startDate, simulatedCompletionDay),
    },
    affectedActivities,
    estimatedCostImpactCents,
    narrative: `Adding a ${extraDelayDays}-day delay to "${target.name}" on ${tower.name} pushes the tower's overall completion from ${formatProjectDate(tower.project.startDate, baselineCompletionDay)} to ${formatProjectDate(tower.project.startDate, simulatedCompletionDay)} — a ${completionDelta}-day shift — and affects ${affectedActivities.length} downstream activit${affectedActivities.length === 1 ? "y" : "ies"}.`,
  };
}
