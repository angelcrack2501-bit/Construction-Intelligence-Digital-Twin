/**
 * MEP (Electrical / Hydrosanitary) network layer for the Digital Twin.
 *
 * A MepSegment carries no snapshot of its own (see the schema comment) —
 * its progress at a given month is computed here, on read, using the exact
 * same schedule engine (schedule.ts) and floor-slicing formula that already
 * drives Unit progress in queries.ts. That's deliberate: "Floor 4 electrical
 * conduit" and "Floor 4 units" are both downstream of the same MEP Rough-in
 * activity, so they should always agree with each other and with the rest
 * of the twin — there's no second source of truth to drift out of sync.
 */
import { prisma } from "../prisma";
import { actualProgressAtDay, plannedProgressAtDay, floorSlice, progressAtDay, scheduleSlipDays, deriveStatus, type ScheduleActivity } from "./schedule";

export type NetworkType = "ELECTRICAL" | "HYDROSANITARY";
export type MepSegmentType = "UNDERGROUND_MAIN" | "VERTICAL_SHAFT" | "FLOOR_CONDUIT" | "PANEL";

export interface MepSegmentView {
  id: string;
  code: string;
  name: string;
  networkType: NetworkType;
  segmentType: MepSegmentType;
  towerId: string;
  towerName: string;
  floorLevel: number | null;
  floorName: string | null;
  progressPct: number;
  plannedProgressPct: number;
  status: string;
}

/** Shared with rooms.ts — the tower's full activity graph, ready for the schedule engine. */
export async function buildTowerScheduleMap(towerId: string): Promise<Map<string, ScheduleActivity>> {
  const activities = await prisma.activity.findMany({ where: { towerId } });
  const map = new Map<string, ScheduleActivity>();
  for (const a of activities) {
    map.set(a.id, {
      id: a.id,
      plannedStartDay: a.plannedStartDay,
      plannedDurationDays: a.plannedDurationDays,
      predecessorActivityId: a.predecessorActivityId,
      delayDays: a.independentDelayDays,
    });
  }
  return map;
}

/** All MEP segments for one tower, with progress/status computed for `month`. Empty array for towers seeded before this feature existed. */
export async function getMepSegmentsForTower(towerId: string, month: number): Promise<MepSegmentView[]> {
  const day = month * 30;
  const segments = await prisma.mepSegment.findMany({
    where: { towerId },
    include: { tower: true, floor: true },
  });
  if (segments.length === 0) return [];

  const scheduleMap = await buildTowerScheduleMap(towerId);
  const floorsCount = segments[0].tower.floorsCount;

  return segments.map((seg) => {
    let progressPct = 100;
    let plannedPct = 100;

    if (seg.activityId) {
      const schedule = scheduleMap.get(seg.activityId);
      if (schedule) {
        if (seg.segmentType === "FLOOR_CONDUIT" || seg.segmentType === "PANEL") {
          const floorIndex = (seg.floor?.level ?? 1) - 1;
          const slice = floorSlice(schedule, floorIndex, floorsCount);
          const slip = scheduleSlipDays(schedule, scheduleMap);
          plannedPct = progressAtDay(slice.plannedStartDay, slice.plannedDurationDays, day);
          progressPct = progressAtDay(slice.plannedStartDay + slip, slice.plannedDurationDays, day);
        } else {
          // VERTICAL_SHAFT — mirrors the whole linked activity (Structural Frame), not floor-sliced.
          plannedPct = plannedProgressAtDay(schedule, day);
          progressPct = actualProgressAtDay(schedule, scheduleMap, day);
        }
      }
    }
    // UNDERGROUND_MAIN (activityId === null): stays at the 100/COMPLETED default —
    // utility mains are treated as pre-existing infrastructure, not tracked against the build schedule.

    const status = seg.activityId ? deriveStatus(plannedPct, progressPct, day, 0) : "COMPLETED";

    return {
      id: seg.id,
      code: seg.code,
      name: seg.name,
      networkType: seg.networkType as NetworkType,
      segmentType: seg.segmentType as MepSegmentType,
      towerId: seg.towerId,
      towerName: seg.tower.name,
      floorLevel: seg.floor?.level ?? null,
      floorName: seg.floor?.name ?? null,
      progressPct,
      plannedProgressPct: plannedPct,
      status,
    };
  });
}

export interface MepSegmentDetail extends MepSegmentView {
  testStatus: string;
}

export async function getMepSegmentDetail(segmentId: string, month: number): Promise<MepSegmentDetail> {
  const segment = await prisma.mepSegment.findUniqueOrThrow({ where: { id: segmentId } });
  const all = await getMepSegmentsForTower(segment.towerId, month);
  const view = all.find((s) => s.id === segmentId)!;
  const testStatus = view.progressPct >= 100 ? "Passed" : view.progressPct > 0 ? "Pending" : "Not yet applicable";
  return { ...view, testStatus };
}
