/**
 * Scaffolds a brand-new, clean project: towers, floors, units, the standard
 * 8-activity construction schedule, MEP network segments, and enough cost
 * lines for the Overview dashboard to render — all with zero delays (a
 * "textbook" baseline, since the creation form has no field for injecting a
 * narrative problem). This is deliberately a separate, simpler generator
 * from prisma/seed.ts: the demo project's hand-tuned Tower 3 story is a
 * fixed narrative fixture, not something a generic factory should risk
 * destabilizing by sharing code with it.
 */
import { prisma } from "../prisma";
import {
  actualStartDay,
  actualProgressAtDay,
  plannedProgressAtDay,
  floorSlice,
  progressAtDay,
  deriveStatus,
  type ScheduleActivity,
} from "./schedule";
import { TOTAL_MONTHS } from "./types";
import { ROOM_DEFS } from "./rooms";

const UNITS_PER_FLOOR = 4;

const ACTIVITY_TEMPLATE = [
  { key: "excavation", name: "Excavation & Earthworks", category: "SITE", start: 1, duration: 20, predecessor: null as string | null },
  { key: "foundation", name: "Foundation", category: "STRUCTURE", start: 21, duration: 25, predecessor: "excavation" },
  { key: "frame", name: "Structural Frame", category: "STRUCTURE", start: 46, duration: 90, predecessor: "foundation" },
  { key: "mep_rough_in", name: "MEP Rough-in", category: "MEP", start: 136, duration: 45, predecessor: "frame" },
  { key: "facade", name: "Facade Installation", category: "FINISHES", start: 136, duration: 60, predecessor: "frame" },
  { key: "elevators", name: "Elevators Installation", category: "MEP", start: 181, duration: 40, predecessor: "frame" },
  { key: "interior_finishes", name: "Interior Finishes", category: "FINISHES", start: 181, duration: 60, predecessor: "mep_rough_in" },
  { key: "final_finishes", name: "Final Finishes & Commissioning", category: "FINISHES", start: 241, duration: 30, predecessor: "interior_finishes" },
] as const;

const COST_RAMP: Record<string, number[]> = {
  Structure: [0.05, 0.18, 0.4, 0.68, 0.88, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
  MEP: [0, 0, 0.05, 0.2, 0.55, 0.85, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0],
  Finishes: [0, 0, 0, 0.02, 0.08, 0.18, 0.35, 0.6, 0.85, 1.0, 1.0, 1.0],
};
const CATEGORY_BUDGET_SHARE: Record<string, number> = { Structure: 0.45, MEP: 0.3, Finishes: 0.25 };

function monthDay(month: number): number {
  return month * 30;
}

export interface CreateProjectInput {
  name: string;
  city: string;
  towersCount: number;
  floorsPerTower: number;
  startDate: Date;
  budgetPlannedCents: bigint;
}

export async function createProject(input: CreateProjectInput): Promise<string> {
  const budgetNum = Number(input.budgetPlannedCents);
  const plannedEndDate = new Date(input.startDate.getTime() + 540 * 24 * 60 * 60 * 1000);

  const project = await prisma.project.create({
    data: {
      name: input.name,
      code: `PRJ-${Date.now().toString(36).toUpperCase()}`,
      description: `${input.towersCount}-tower development created via the Project Hub. All data is generated on a clean, zero-delay baseline schedule.`,
      city: input.city,
      startDate: input.startDate,
      plannedEndDate,
      budgetPlannedCents: input.budgetPlannedCents,
      currency: "USD",
      currentMonth: 0,
      status: "ACTIVE",
    },
  });

  for (let towerIndex = 1; towerIndex <= input.towersCount; towerIndex++) {
    const tower = await prisma.tower.create({
      data: {
        projectId: project.id,
        name: `Tower ${towerIndex}`,
        floorsCount: input.floorsPerTower,
        unitsPerFloor: UNITS_PER_FLOOR,
        sortOrder: towerIndex,
      },
    });

    const floors: { id: string; level: number }[] = [];
    for (let level = 1; level <= input.floorsPerTower; level++) {
      const floor = await prisma.floor.create({ data: { towerId: tower.id, level, name: `Floor ${level}` } });
      floors.push({ id: floor.id, level });
    }

    const activityIdByKey = new Map<string, string>();
    for (const t of ACTIVITY_TEMPLATE) {
      const created = await prisma.activity.create({
        data: {
          projectId: project.id,
          towerId: tower.id,
          name: t.name,
          category: t.category,
          plannedStartDay: t.start,
          plannedDurationDays: t.duration,
          independentDelayDays: 0,
          predecessorActivityId: t.predecessor ? activityIdByKey.get(t.predecessor) ?? null : null,
        },
      });
      activityIdByKey.set(t.key, created.id);
    }

    const scheduleById = new Map<string, ScheduleActivity>();
    for (const t of ACTIVITY_TEMPLATE) {
      scheduleById.set(activityIdByKey.get(t.key)!, {
        id: activityIdByKey.get(t.key)!,
        plannedStartDay: t.start,
        plannedDurationDays: t.duration,
        predecessorActivityId: t.predecessor ? activityIdByKey.get(t.predecessor)! : null,
        delayDays: 0,
      });
    }

    for (const t of ACTIVITY_TEMPLATE) {
      const activityId = activityIdByKey.get(t.key)!;
      const schedule = scheduleById.get(activityId)!;
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const day = monthDay(month);
        const plannedPct = plannedProgressAtDay(schedule, day);
        const actualPct = actualProgressAtDay(schedule, scheduleById, day);
        await prisma.activitySnapshot.create({
          data: {
            activityId,
            month,
            status: deriveStatus(plannedPct, actualPct, day, actualStartDay(schedule, scheduleById)),
            actualProgressPct: Number(actualPct.toFixed(1)),
            plannedProgressPct: Number(plannedPct.toFixed(1)),
            delayDays: 0,
          },
        });
      }
    }

    // Units (floor-sliced from MEP Rough-in, same visual/progress logic as the demo project)
    const mepSchedule = scheduleById.get(activityIdByKey.get("mep_rough_in")!)!;
    const roomRows: { elementId: string; type: string; name: string; code: string }[] = [];
    for (const floor of floors) {
      for (let u = 1; u <= UNITS_PER_FLOOR; u++) {
        const code = `T${towerIndex}-F${floor.level}-U${String(u).padStart(2, "0")}`;
        const element = await prisma.element.create({
          data: {
            floorId: floor.id,
            towerId: tower.id,
            code,
            name: `Unit ${floor.level}${String.fromCharCode(64 + u)}`,
            type: "UNIT",
            areaM2: 80,
            primaryMaterial: "Concrete frame / drywall partitions",
            plannedQuantity: 80,
            quantityUnit: "m2",
            activityId: mepSchedule.id,
          },
        });
        for (const roomDef of ROOM_DEFS) {
          roomRows.push({ elementId: element.id, type: roomDef.type, name: roomDef.name, code: roomDef.code });
        }
        const slice = floorSlice(mepSchedule, floor.level - 1, input.floorsPerTower);
        for (let month = 1; month <= TOTAL_MONTHS; month++) {
          const day = monthDay(month);
          const actualPct = progressAtDay(slice.plannedStartDay, slice.plannedDurationDays, day);
          await prisma.elementSnapshot.create({
            data: {
              elementId: element.id,
              month,
              status: deriveStatus(actualPct, actualPct, day, slice.plannedStartDay),
              progressPct: Number(actualPct.toFixed(1)),
            },
          });
        }
      }
    }
    await prisma.room.createMany({ data: roomRows });

    // Foundation + Core structural elements, mirroring their whole activity 1:1 (no floor-slicing)
    const groundFloor = floors[0];
    const structuralDefs = [
      { code: "FOUNDATION", name: "Foundation", activityKey: "foundation" },
      { code: "CORE", name: "Core Structure", activityKey: "frame" },
    ] as const;
    for (const def of structuralDefs) {
      const activityId = activityIdByKey.get(def.activityKey)!;
      const schedule = scheduleById.get(activityId)!;
      const element = await prisma.element.create({
        data: {
          floorId: groundFloor.id,
          towerId: tower.id,
          code: `T${towerIndex}-${def.code}`,
          name: def.name,
          type: "STRUCTURAL",
          primaryMaterial: "Reinforced concrete",
          plannedQuantity: 1,
          quantityUnit: "system",
          activityId,
        },
      });
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const day = monthDay(month);
        const actualPct = actualProgressAtDay(schedule, scheduleById, day);
        await prisma.elementSnapshot.create({
          data: { elementId: element.id, month, status: deriveStatus(actualPct, actualPct, day, actualStartDay(schedule, scheduleById)), progressPct: Number(actualPct.toFixed(1)) },
        });
      }
    }

    // MEP network segments — same structure as the demo project (src/lib/twin/mep.ts computes progress on read)
    const frameSchedule = scheduleById.get(activityIdByKey.get("frame")!)!;
    for (const networkType of ["ELECTRICAL", "HYDROSANITARY"] as const) {
      await prisma.mepSegment.create({
        data: { towerId: tower.id, networkType, segmentType: "UNDERGROUND_MAIN", code: `T${towerIndex}-${networkType}-MAIN`, name: `${networkType === "ELECTRICAL" ? "Electrical" : "Hydrosanitary"} Service Main` },
      });
      await prisma.mepSegment.create({
        data: { towerId: tower.id, networkType, segmentType: "VERTICAL_SHAFT", code: `T${towerIndex}-${networkType}-SHAFT`, name: `${networkType === "ELECTRICAL" ? "Electrical" : "Hydrosanitary"} Vertical Shaft`, activityId: frameSchedule.id },
      });
      for (const floor of floors) {
        await prisma.mepSegment.create({
          data: {
            towerId: tower.id,
            floorId: floor.id,
            networkType,
            segmentType: "FLOOR_CONDUIT",
            code: `T${towerIndex}-${networkType}-F${floor.level}`,
            name: `${networkType === "ELECTRICAL" ? "Electrical Conduit" : "Hydrosanitary Piping"} — Floor ${floor.level}`,
            activityId: mepSchedule.id,
          },
        });
      }
    }
    await prisma.mepSegment.create({
      data: { towerId: tower.id, floorId: groundFloor.id, networkType: "ELECTRICAL", segmentType: "PANEL", code: `T${towerIndex}-ELECTRICAL-PANEL`, name: "Main Distribution Panel", activityId: mepSchedule.id },
    });

    // Minimal cost lines so the Overview dashboard has real (if simple) budget data to show
    const towerBudgetCents = budgetNum / input.towersCount;
    for (const category of ["Structure", "MEP", "Finishes"]) {
      const categoryTotalCents = towerBudgetCents * CATEGORY_BUDGET_SHARE[category];
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const plannedCents = Math.round(categoryTotalCents * COST_RAMP[category][month - 1]);
        await prisma.costLine.create({ data: { projectId: project.id, towerId: tower.id, category, month, plannedCents, actualCents: plannedCents } });
      }
    }
  }

  await prisma.auditLog.create({
    data: {
      projectId: project.id,
      action: "PROJECT_CREATED",
      actor: "user",
      summary: `Project "${input.name}" created with ${input.towersCount} tower(s), ${input.floorsPerTower} floor(s) each, and a $${(budgetNum / 100).toLocaleString("en-US")} budget.`,
      detailJson: JSON.stringify({ towersCount: input.towersCount, floorsPerTower: input.floorsPerTower, budgetPlannedCents: budgetNum }),
    },
  });

  return project.id;
}
