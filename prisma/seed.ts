/**
 * Seeds "Meridian Towers" — a fully fictitious 4-tower residential project
 * used as the demo dataset for the Construction Intelligence Digital Twin
 * PoC. No real company's data is used anywhere in this file.
 *
 * Deterministic: every number here is either a hand-authored narrative
 * constant (e.g. Tower 3's structural delay) or derived from it via the
 * shared schedule engine (src/lib/twin/schedule.ts) — nothing is random, so
 * re-running this script always produces the exact same dataset and the
 * exact same Intelligence Engine findings.
 */
import { PrismaClient } from "@prisma/client";
import {
  actualStartDay,
  floorSlice,
  plannedProgressAtDay,
  actualProgressAtDay,
  progressAtDay,
  scheduleSlipDays,
  deriveStatus,
  type ScheduleActivity,
} from "../src/lib/twin/schedule";
import { extractDocument } from "../src/lib/twin/document-extractor";
import { TOTAL_MONTHS } from "../src/lib/twin/types";
import { ROOM_DEFS } from "../src/lib/twin/rooms";
import { requireId } from "../src/lib/db-safety";

const prisma = new PrismaClient();

const PROJECT_NAME = "Meridian Towers";
// "Today" in the fictional timeline — the interesting mid-construction state
// with Tower 3's active deviation, shown by default. TOTAL_MONTHS (imported,
// currently 12) is how far the seeded dataset extends, all the way through
// project completion — kept separate so scrubbing the timeline forward past
// "today" to see the finished result doesn't change what the app opens to.
const CURRENT_MONTH = 6;

// --- Activity template shared by every tower --------------------------------
// [key, name, category, plannedStartDay, plannedDurationDays, predecessorKey]
const ACTIVITY_TEMPLATE = [
  { key: "excavation", name: "Excavation & Earthworks", category: "SITE", start: 1, duration: 20, predecessor: null as string | null },
  { key: "foundation", name: "Foundation", category: "STRUCTURE", start: 21, duration: 25, predecessor: "excavation" },
  { key: "frame", name: "Structural Frame (Floors 1-12)", category: "STRUCTURE", start: 46, duration: 90, predecessor: "foundation" },
  { key: "mep_rough_in", name: "MEP Rough-in", category: "MEP", start: 136, duration: 45, predecessor: "frame" },
  { key: "facade", name: "Facade Installation", category: "FINISHES", start: 136, duration: 60, predecessor: "frame" },
  { key: "elevators", name: "Elevators Installation", category: "MEP", start: 181, duration: 40, predecessor: "frame" },
  { key: "interior_finishes", name: "Interior Finishes", category: "FINISHES", start: 181, duration: 60, predecessor: "mep_rough_in" },
  { key: "final_finishes", name: "Final Finishes & Commissioning", category: "FINISHES", start: 241, duration: 30, predecessor: "interior_finishes" },
] as const;

// Narrative: independent schedule slip applied to one activity per tower.
// Everything downstream cascades automatically through the shared schedule engine.
const TOWER_CONFIG = [
  { name: "Tower 1 - Aurora", floorsCount: 12, unitsPerFloor: 4, sortOrder: 1, delays: {} as Record<string, number> },
  { name: "Tower 2 - Solstice", floorsCount: 12, unitsPerFloor: 4, sortOrder: 2, delays: {} as Record<string, number> },
  { name: "Tower 3 - Meridian", floorsCount: 12, unitsPerFloor: 4, sortOrder: 3, delays: { frame: 12 } }, // rebar delivery delay — the flagship deviation
  { name: "Tower 4 - Horizon", floorsCount: 12, unitsPerFloor: 4, sortOrder: 4, delays: { mep_rough_in: 4 } }, // minor independent MEP supplier delay
];

function monthDay(month: number): number {
  return month * 30;
}

async function main() {
  console.log(`Clearing existing "${PROJECT_NAME}" data...`);
  const existing = await prisma.project.findFirst({ where: { name: PROJECT_NAME } });
  if (existing) {
    // Provably always a defined string here (existing.id), but this
    // deleteMany chain is exactly the destructive-multi-row-filter shape
    // that caused the Sept 2026 data-loss incident (see src/lib/db-safety.ts)
    // — guarding it explicitly costs nothing and documents the intent.
    const projectId = requireId(existing.id, "existing.id");
    // Design/Scenario (added after this cleanup block was first written —
    // exactly the kind of drift Fase 4.5's audit exists to catch) also carry
    // a projectId FK with no cascade delete; omitting them here is what made
    // `npm run db:seed` non-idempotent as soon as a Design Studio session
    // left an approved design in the demo project.
    await prisma.design.deleteMany({ where: { projectId } });
    await prisma.scenario.deleteMany({ where: { projectId } });
    await prisma.document.deleteMany({ where: { projectId } });
    await prisma.incident.deleteMany({ where: { projectId } });
    await prisma.costLine.deleteMany({ where: { projectId } });
    await prisma.elementSnapshot.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.room.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.unitFinishSelection.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.element.deleteMany({ where: { floor: { tower: { projectId } } } });
    await prisma.mepSegment.deleteMany({ where: { tower: { projectId } } });
    await prisma.activitySnapshot.deleteMany({ where: { activity: { projectId } } });
    await prisma.auditLog.deleteMany({ where: { projectId } });
    await prisma.activity.deleteMany({ where: { projectId } });
    await prisma.floor.deleteMany({ where: { tower: { projectId } } });
    await prisma.materialSnapshot.deleteMany({ where: { material: { projectId } } });
    await prisma.material.deleteMany({ where: { projectId } });
    await prisma.supplier.deleteMany({ where: { projectId } });
    await prisma.tower.deleteMany({ where: { projectId } });
    await prisma.project.delete({ where: { id: projectId } });
  }

  const startDate = new Date("2026-01-05T00:00:00Z");
  const plannedEndDate = new Date(startDate.getTime() + 540 * 24 * 60 * 60 * 1000); // ~18 months overall project milestone (permits, occupancy, etc. beyond the modeled construction activities, which finish by day ~283 / Month 10)

  const project = await prisma.project.create({
    data: {
      name: PROJECT_NAME,
      code: "MER-2026",
      description:
        "Fictitious 4-tower residential development used as a Construction Intelligence Digital Twin proof of concept. All data is invented for demonstration purposes.",
      city: "Fictional City",
      startDate,
      plannedEndDate,
      budgetPlannedCents: BigInt(45_000_000_00),
      currency: "USD",
      currentMonth: CURRENT_MONTH,
    },
  });
  const projectId = project.id;
  const budgetPlannedCentsNum = Number(project.budgetPlannedCents);

  // --- Suppliers ---------------------------------------------------------
  const supplierDefs = [
    { key: "concreteworks", name: "ConcreteWorks Ltd", category: "Concrete", leadTimeDays: 3, reliabilityScore: 90 },
    { key: "steelsource", name: "SteelSource Inc", category: "Steel & Rebar", leadTimeDays: 21, reliabilityScore: 65 },
    { key: "buildboard", name: "BuildBoard Co", category: "Drywall", leadTimeDays: 7, reliabilityScore: 85 },
    { key: "powerline", name: "PowerLine Supplies", category: "Electrical", leadTimeDays: 10, reliabilityScore: 88 },
    { key: "surfacecraft", name: "SurfaceCraft", category: "Finishes", leadTimeDays: 14, reliabilityScore: 82 },
  ];
  const suppliers = new Map<string, string>();
  for (const s of supplierDefs) {
    const created = await prisma.supplier.create({
      data: { projectId, name: s.name, category: s.category, leadTimeDays: s.leadTimeDays, reliabilityScore: s.reliabilityScore },
    });
    suppliers.set(s.key, created.id);
  }

  // --- Materials + monthly snapshots (hand-authored narrative numbers) ---
  // [key, name, unit, category, supplierKey, unitCostCents, monthly: {planned, actual, stock, status}[6]]
  const materialDefs = [
    {
      key: "concrete", name: "Ready-Mix Concrete", unit: "m3", category: "Structure", supplierKey: "concreteworks", unitCostCents: 12000,
      monthly: [
        { planned: 400, actual: 380, stock: 120, status: "OK" },
        { planned: 1400, actual: 1350, stock: 150, status: "OK" },
        { planned: 3200, actual: 3100, stock: 140, status: "OK" },
        { planned: 5400, actual: 5300, stock: 160, status: "OK" },
        { planned: 7600, actual: 7500, stock: 130, status: "OK" },
        { planned: 8800, actual: 8700, stock: 110, status: "OK" },
        { planned: 9000, actual: 8900, stock: 105, status: "OK" }, // structure phase essentially done; only minor sitework concrete remains
        { planned: 9100, actual: 9000, stock: 100, status: "OK" },
        { planned: 9150, actual: 9060, stock: 100, status: "OK" },
        { planned: 9180, actual: 9090, stock: 100, status: "OK" },
        { planned: 9200, actual: 9110, stock: 100, status: "OK" },
        { planned: 9200, actual: 9110, stock: 100, status: "OK" },
      ],
    },
    {
      key: "rebar", name: "Rebar Grade 60", unit: "ton", category: "Structure", supplierKey: "steelsource", unitCostCents: 89000,
      monthly: [
        { planned: 60, actual: 55, stock: 45, status: "OK" },
        { planned: 220, actual: 210, stock: 38, status: "OK" },
        { planned: 520, actual: 480, stock: 12, status: "LOW" }, // delayed delivery incident hits here
        { planned: 880, actual: 790, stock: 8, status: "LOW" },
        { planned: 1150, actual: 1040, stock: 6, status: "CRITICAL" },
        { planned: 1240, actual: 1120, stock: 4, status: "CRITICAL" },
        { planned: 1280, actual: 1150, stock: 42, status: "OK" }, // OC-2026-0142 resupply order (see documents) arrives, resolving the shortage
        { planned: 1300, actual: 1180, stock: 38, status: "OK" },
        { planned: 1320, actual: 1200, stock: 34, status: "OK" },
        { planned: 1330, actual: 1210, stock: 32, status: "OK" },
        { planned: 1330, actual: 1215, stock: 32, status: "OK" },
        { planned: 1330, actual: 1215, stock: 32, status: "OK" },
      ],
    },
    {
      key: "steel_beams", name: "Structural Steel Beams", unit: "ton", category: "Structure", supplierKey: "steelsource", unitCostCents: 145000,
      monthly: [
        { planned: 10, actual: 10, stock: 25, status: "OK" },
        { planned: 40, actual: 38, stock: 30, status: "OK" },
        { planned: 95, actual: 90, stock: 28, status: "OK" },
        { planned: 160, actual: 152, stock: 26, status: "OK" },
        { planned: 210, actual: 200, stock: 22, status: "OK" },
        { planned: 230, actual: 220, stock: 20, status: "OK" },
        { planned: 235, actual: 225, stock: 18, status: "OK" },
        { planned: 238, actual: 228, stock: 16, status: "OK" },
        { planned: 240, actual: 230, stock: 15, status: "OK" },
        { planned: 240, actual: 230, stock: 15, status: "OK" },
        { planned: 240, actual: 230, stock: 15, status: "OK" },
        { planned: 240, actual: 230, stock: 15, status: "OK" },
      ],
    },
    {
      key: "drywall", name: "Drywall Sheets", unit: "un", category: "Finishes", supplierKey: "buildboard", unitCostCents: 1450,
      monthly: [
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 200, status: "OK" },
        { planned: 0, actual: 0, stock: 600, status: "OK" },
        { planned: 300, actual: 180, stock: 900, status: "OK" },
        { planned: 900, actual: 520, stock: 1100, status: "OK" },
        { planned: 2200, actual: 1600, stock: 2200, status: "OK" }, // Interior Finishes ramps up
        { planned: 4000, actual: 3200, stock: 1800, status: "OK" },
        { planned: 5200, actual: 4500, stock: 1500, status: "OK" },
        { planned: 5600, actual: 5300, stock: 1300, status: "OK" },
        { planned: 5700, actual: 5600, stock: 1200, status: "OK" },
        { planned: 5700, actual: 5700, stock: 1150, status: "OK" },
      ],
    },
    {
      key: "electrical_cable", name: "Electrical Cable", unit: "m", category: "MEP", supplierKey: "powerline", unitCostCents: 320,
      monthly: [
        { planned: 0, actual: 0, stock: 500, status: "OK" },
        { planned: 0, actual: 0, stock: 500, status: "OK" },
        { planned: 1200, actual: 1100, stock: 3400, status: "OK" },
        { planned: 4800, actual: 4300, stock: 4200, status: "OK" },
        { planned: 9600, actual: 8200, stock: 3600, status: "OK" },
        { planned: 13500, actual: 11400, stock: 3100, status: "OK" },
        { planned: 16000, actual: 14000, stock: 3600, status: "OK" },
        { planned: 18000, actual: 16500, stock: 3200, status: "OK" },
        { planned: 19500, actual: 18500, stock: 2800, status: "OK" },
        { planned: 20200, actual: 19800, stock: 2600, status: "OK" },
        { planned: 20400, actual: 20200, stock: 2500, status: "OK" },
        { planned: 20400, actual: 20400, stock: 2450, status: "OK" },
      ],
    },
    {
      key: "pvc_pipe", name: "PVC Conduit Pipe", unit: "m", category: "MEP", supplierKey: "powerline", unitCostCents: 210,
      monthly: [
        { planned: 0, actual: 0, stock: 800, status: "OK" },
        { planned: 0, actual: 0, stock: 800, status: "OK" },
        { planned: 900, actual: 850, stock: 2600, status: "OK" },
        { planned: 3600, actual: 3300, stock: 3100, status: "OK" },
        { planned: 7200, actual: 6100, stock: 2800, status: "OK" },
        { planned: 10100, actual: 8500, stock: 2400, status: "OK" },
        { planned: 12000, actual: 10200, stock: 2800, status: "OK" },
        { planned: 13500, actual: 12200, stock: 2500, status: "OK" },
        { planned: 14500, actual: 13800, stock: 2200, status: "OK" },
        { planned: 15000, actual: 14700, stock: 2000, status: "OK" },
        { planned: 15100, actual: 15000, stock: 1950, status: "OK" },
        { planned: 15100, actual: 15100, stock: 1900, status: "OK" },
      ],
    },
    {
      key: "ceramic_tile", name: "Ceramic Floor Tile", unit: "m2", category: "Finishes", supplierKey: "surfacecraft", unitCostCents: 1800,
      monthly: [
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 500, status: "OK" },
        { planned: 0, actual: 0, stock: 1400, status: "OK" },
        { planned: 200, actual: 60, stock: 1900, status: "OK" },
        { planned: 2000, actual: 1200, stock: 3500, status: "OK" },
        { planned: 5000, actual: 4000, stock: 2800, status: "OK" },
        { planned: 8000, actual: 7200, stock: 2000, status: "OK" },
        { planned: 9500, actual: 9200, stock: 1600, status: "OK" },
        { planned: 9700, actual: 9600, stock: 1500, status: "OK" },
        { planned: 9700, actual: 9700, stock: 1450, status: "OK" },
      ],
    },
    {
      key: "paint", name: "Interior Paint", unit: "gal", category: "Finishes", supplierKey: "surfacecraft", unitCostCents: 2600,
      monthly: [
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 0, status: "OK" },
        { planned: 0, actual: 0, stock: 200, status: "OK" },
        { planned: 0, actual: 0, stock: 480, status: "OK" },
        { planned: 60, actual: 20, stock: 600, status: "OK" },
        { planned: 400, actual: 250, stock: 900, status: "OK" },
        { planned: 1200, actual: 900, stock: 800, status: "OK" },
        { planned: 2200, actual: 1900, stock: 700, status: "OK" },
        { planned: 2800, actual: 2600, stock: 600, status: "OK" },
        { planned: 3000, actual: 2900, stock: 550, status: "OK" },
        { planned: 3000, actual: 3000, stock: 520, status: "OK" },
      ],
    },
  ];

  const materials = new Map<string, string>();
  for (const m of materialDefs) {
    const created = await prisma.material.create({
      data: { projectId, name: m.name, unit: m.unit, category: m.category, supplierId: suppliers.get(m.supplierKey) },
    });
    materials.set(m.key, created.id);
    for (let i = 0; i < TOTAL_MONTHS; i++) {
      const row = m.monthly[i];
      await prisma.materialSnapshot.create({
        data: {
          materialId: created.id,
          month: i + 1,
          plannedQty: row.planned,
          actualQty: row.actual,
          stockQty: row.stock,
          unitCostCents: m.unitCostCents,
          status: row.status,
        },
      });
    }
  }
  console.log(`Created ${materialDefs.length} materials with ${TOTAL_MONTHS} months of snapshots each.`);

  // --- Towers, floors, activities, elements -------------------------------
  for (const towerCfg of TOWER_CONFIG) {
    const tower = await prisma.tower.create({
      data: {
        projectId,
        name: towerCfg.name,
        floorsCount: towerCfg.floorsCount,
        unitsPerFloor: towerCfg.unitsPerFloor,
        sortOrder: towerCfg.sortOrder,
      },
    });

    // Floors
    const floors: { id: string; level: number }[] = [];
    for (let level = 1; level <= towerCfg.floorsCount; level++) {
      const floor = await prisma.floor.create({
        data: { towerId: tower.id, level, name: `Floor ${level}` },
      });
      floors.push({ id: floor.id, level });
    }

    // Activities (create in template order so predecessors already exist)
    const activityIdByKey = new Map<string, string>();
    for (const t of ACTIVITY_TEMPLATE) {
      const created = await prisma.activity.create({
        data: {
          projectId,
          towerId: tower.id,
          name: t.name,
          category: t.category,
          plannedStartDay: t.start,
          plannedDurationDays: t.duration,
          independentDelayDays: towerCfg.delays[t.key] ?? 0,
          predecessorActivityId: t.predecessor ? activityIdByKey.get(t.predecessor) ?? null : null,
        },
      });
      activityIdByKey.set(t.key, created.id);
    }

    // Build the ScheduleActivity map (with this tower's independent delays) for the shared engine
    const scheduleById = new Map<string, ScheduleActivity>();
    for (const t of ACTIVITY_TEMPLATE) {
      scheduleById.set(activityIdByKey.get(t.key)!, {
        id: activityIdByKey.get(t.key)!,
        plannedStartDay: t.start,
        plannedDurationDays: t.duration,
        predecessorActivityId: t.predecessor ? activityIdByKey.get(t.predecessor)! : null,
        delayDays: towerCfg.delays[t.key] ?? 0,
      });
    }

    // Activity snapshots for months 1..6
    for (const t of ACTIVITY_TEMPLATE) {
      const activityId = activityIdByKey.get(t.key)!;
      const schedule = scheduleById.get(activityId)!;
      const slip = scheduleSlipDays(schedule, scheduleById);
      const actualStart = actualStartDay(schedule, scheduleById);
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const day = monthDay(month);
        const plannedPct = plannedProgressAtDay(schedule, day);
        const actualPct = actualProgressAtDay(schedule, scheduleById, day);
        await prisma.activitySnapshot.create({
          data: {
            activityId,
            month,
            status: deriveStatus(plannedPct, actualPct, day, actualStart),
            actualProgressPct: Number(actualPct.toFixed(1)),
            plannedProgressPct: Number(plannedPct.toFixed(1)),
            delayDays: Math.max(0, slip),
          },
        });
      }
    }

    // --- Elements -----------------------------------------------------
    // Units: 4 per floor, primary activity = MEP Rough-in, floor-sliced bottom-up.
    // This is deliberately the activity that's mid-progress at month 6 for
    // every tower, so Tower 3's delay is visibly legible unit-by-unit in the
    // 3D twin instead of every tower looking identically "done" or "not started."
    const mepSchedule = scheduleById.get(activityIdByKey.get("mep_rough_in")!)!;
    const mepSlip = scheduleSlipDays(mepSchedule, scheduleById);

    const roomRows: { elementId: string; type: string; name: string; code: string }[] = [];
    for (const floor of floors) {
      for (let u = 1; u <= towerCfg.unitsPerFloor; u++) {
        const code = `${tower.name.split(" ")[1]}-F${floor.level}-U${String(u).padStart(2, "0")}`;
        const element = await prisma.element.create({
          data: {
            floorId: floor.id,
            towerId: tower.id,
            code,
            name: `Unit ${floor.level}${String.fromCharCode(64 + u)}`,
            type: "UNIT",
            areaM2: 78 + (u % 2) * 12,
            primaryMaterial: "Concrete frame / drywall partitions",
            plannedQuantity: 78 + (u % 2) * 12,
            quantityUnit: "m2",
            activityId: mepSchedule.id,
          },
        });
        for (const roomDef of ROOM_DEFS) {
          roomRows.push({ elementId: element.id, type: roomDef.type, name: roomDef.name, code: roomDef.code });
        }

        const slice = floorSlice(mepSchedule, floor.level - 1, towerCfg.floorsCount);
        for (let month = 1; month <= TOTAL_MONTHS; month++) {
          const day = monthDay(month);
          const plannedPct = progressAtDay(slice.plannedStartDay, slice.plannedDurationDays, day);
          const actualPct = progressAtDay(slice.plannedStartDay + mepSlip, slice.plannedDurationDays, day);
          await prisma.elementSnapshot.create({
            data: {
              elementId: element.id,
              month,
              status: deriveStatus(plannedPct, actualPct, day, slice.plannedStartDay + mepSlip),
              progressPct: Number(actualPct.toFixed(1)),
            },
          });
        }
      }
    }
    await prisma.room.createMany({ data: roomRows });

    // Common areas + structural elements: non-sliced, mirror their linked activity's own snapshot 1:1.
    const groundFloor = floors[0];
    const topFloor = floors[floors.length - 1];
    const nonSlicedDefs = [
      { code: "LOBBY", name: "Main Lobby", type: "COMMON_AREA", floor: groundFloor, activityKey: "final_finishes", areaM2: 220, material: "Stone flooring / glass curtain wall", qty: 220, unit: "m2" },
      { code: "PARKING", name: "Parking Level", type: "COMMON_AREA", floor: groundFloor, activityKey: "interior_finishes", areaM2: 1800, material: "Painted concrete", qty: 60, unit: "spaces" },
      { code: "AMENITY", name: "Amenity Deck", type: "COMMON_AREA", floor: topFloor, activityKey: "facade", areaM2: 340, material: "Composite decking / glass railing", qty: 340, unit: "m2" },
      { code: "FOUNDATION", name: "Foundation", type: "STRUCTURAL", floor: groundFloor, activityKey: "foundation", areaM2: null, material: "Reinforced concrete", qty: 1, unit: "system" },
      { code: "CORE", name: "Core Structure", type: "STRUCTURAL", floor: groundFloor, activityKey: "frame", areaM2: null, material: "Reinforced concrete / rebar", qty: 1, unit: "system" },
    ] as const;

    for (const def of nonSlicedDefs) {
      const activityId = activityIdByKey.get(def.activityKey)!;
      const schedule = scheduleById.get(activityId)!;
      const element = await prisma.element.create({
        data: {
          floorId: def.floor.id,
          towerId: tower.id,
          code: `${tower.name.split(" ")[1]}-${def.code}`,
          name: def.name,
          type: def.type,
          areaM2: def.areaM2 ?? undefined,
          primaryMaterial: def.material,
          plannedQuantity: def.qty,
          quantityUnit: def.unit,
          activityId,
        },
      });
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const day = monthDay(month);
        const plannedPct = plannedProgressAtDay(schedule, day);
        const actualPct = actualProgressAtDay(schedule, scheduleById, day);
        const start = actualStartDay(schedule, scheduleById);
        await prisma.elementSnapshot.create({
          data: {
            elementId: element.id,
            month,
            status: deriveStatus(plannedPct, actualPct, day, start),
            progressPct: Number(actualPct.toFixed(1)),
          },
        });
      }
    }

    // --- MEP network segments (Electrical + Hydrosanitary) --------------
    // No snapshots stored here — progress is computed on read (src/lib/twin/mep.ts)
    // using the exact same schedule/floor-slicing math as the units above, so
    // the network always agrees with the structure it runs through.
    const frameSchedule = scheduleById.get(activityIdByKey.get("frame")!)!;
    const towerCode = tower.name.split(" ")[1];
    for (const networkType of ["ELECTRICAL", "HYDROSANITARY"] as const) {
      await prisma.mepSegment.create({
        data: {
          towerId: tower.id,
          networkType,
          segmentType: "UNDERGROUND_MAIN",
          code: `${towerCode}-${networkType}-MAIN`,
          name: `${networkType === "ELECTRICAL" ? "Electrical" : "Hydrosanitary"} Service Main`,
        },
      });
      await prisma.mepSegment.create({
        data: {
          towerId: tower.id,
          networkType,
          segmentType: "VERTICAL_SHAFT",
          code: `${towerCode}-${networkType}-SHAFT`,
          name: `${networkType === "ELECTRICAL" ? "Electrical" : "Hydrosanitary"} Vertical Shaft`,
          activityId: frameSchedule.id,
        },
      });
      for (const floor of floors) {
        await prisma.mepSegment.create({
          data: {
            towerId: tower.id,
            floorId: floor.id,
            networkType,
            segmentType: "FLOOR_CONDUIT",
            code: `${towerCode}-${networkType}-F${floor.level}`,
            name: `${networkType === "ELECTRICAL" ? "Electrical Conduit" : "Hydrosanitary Piping"} — Floor ${floor.level}`,
            activityId: mepSchedule.id,
          },
        });
      }
    }
    await prisma.mepSegment.create({
      data: {
        towerId: tower.id,
        floorId: floors[0].id,
        networkType: "ELECTRICAL",
        segmentType: "PANEL",
        code: `${towerCode}-ELECTRICAL-PANEL`,
        name: "Main Distribution Panel",
        activityId: mepSchedule.id,
      },
    });

    // --- Cost lines (Structure / MEP / Finishes), monthly ramp per category ---
    const costRamp: Record<string, number[]> = {
      Structure: [0.05, 0.18, 0.4, 0.68, 0.88, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0],
      MEP: [0, 0, 0.05, 0.2, 0.55, 0.85, 0.95, 1.0, 1.0, 1.0, 1.0, 1.0],
      Finishes: [0, 0, 0, 0.02, 0.08, 0.18, 0.35, 0.6, 0.85, 1.0, 1.0, 1.0],
    };
    const categoryBudgetShare: Record<string, number> = { Structure: 0.45, MEP: 0.3, Finishes: 0.25 };
    const towerBudgetCents = budgetPlannedCentsNum / TOWER_CONFIG.length;
    const isOverrunTower = towerCfg.name.startsWith("Tower 3");

    for (const category of ["Structure", "MEP", "Finishes"]) {
      const categoryTotalCents = towerBudgetCents * categoryBudgetShare[category];
      for (let month = 1; month <= TOTAL_MONTHS; month++) {
        const plannedCents = Math.round(categoryTotalCents * costRamp[category][month - 1]);
        const overrunFactor = isOverrunTower && category === "Structure" ? 1.12 : 1.0;
        const actualCents = Math.round(plannedCents * overrunFactor);
        await prisma.costLine.create({
          data: { projectId, towerId: tower.id, category, month, plannedCents, actualCents },
        });
      }
    }

    console.log(`Seeded tower "${tower.name}": ${floors.length} floors, ${ACTIVITY_TEMPLATE.length} activities, ${floors.length * towerCfg.unitsPerFloor + nonSlicedDefs.length} elements.`);
  }

  // --- Project-level cost lines (Site, Overhead) --------------------------
  const projectRamp = [0.1, 0.25, 0.42, 0.6, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0];
  for (const category of ["Site", "Overhead"]) {
    const totalCents = budgetPlannedCentsNum * (category === "Site" ? 0.03 : 0.05);
    for (let month = 1; month <= TOTAL_MONTHS; month++) {
      const plannedCents = Math.round(totalCents * projectRamp[month - 1]);
      await prisma.costLine.create({
        data: { projectId, towerId: null, category, month, plannedCents, actualCents: Math.round(plannedCents * 1.02) },
      });
    }
  }

  // --- Incidents -----------------------------------------------------------
  const towers = await prisma.tower.findMany({ where: { projectId } });
  const towerByName = new Map(towers.map((t) => [t.name, t]));
  const tower3 = towerByName.get("Tower 3 - Meridian")!;
  const tower1 = towerByName.get("Tower 1 - Aurora")!;
  const tower4 = towerByName.get("Tower 4 - Horizon")!;

  await prisma.incident.createMany({
    data: [
      {
        projectId, towerId: null, month: 1, severity: "LOW", status: "RESOLVED",
        title: "Site access road temporary closure",
        description: "The municipal access road adjacent to the site was closed for 2 days for utility work, briefly delaying material deliveries. Resolved without schedule impact.",
      },
      {
        projectId, towerId: tower1.id, month: 2, severity: "LOW", status: "RESOLVED",
        title: "Minor safety observation — site fencing",
        description: "A section of perimeter fencing on Tower 1 was found improperly secured during a routine safety walk. Corrected the same day.",
      },
      {
        projectId, towerId: tower3.id, month: 3, severity: "HIGH", status: "OPEN",
        title: "Rebar delivery delay — SteelSource Inc",
        description: "SteelSource Inc delayed a scheduled Rebar Grade 60 delivery for Tower 3 by 9 days, directly impacting the Structural Frame activity's progress on that tower.",
      },
      {
        projectId, towerId: tower3.id, month: 4, severity: "MEDIUM", status: "RESOLVED",
        title: "Formwork rework required — Tower 3, Floors 6-8",
        description: "A formwork alignment issue on Tower 3 floors 6-8 required partial rework, adding roughly 3 days to the recovery timeline on top of the supplier delay.",
      },
      {
        projectId, towerId: tower4.id, month: 5, severity: "MEDIUM", status: "RESOLVED",
        title: "Concrete pour rejected — quality test failure",
        description: "A concrete pour on Tower 4 failed a compressive strength test and was rejected. The pour was redone within the same week with no material schedule impact.",
      },
      {
        projectId, towerId: tower3.id, month: 6, severity: "HIGH", status: "OPEN",
        title: "Rebar stock critical — risk to upcoming structural work",
        description: "Rebar Grade 60 stock is at its lowest level of the project (4 tons on hand) against a 21-day supplier lead time. Any additional structural change order on Tower 3 or Tower 4 would be at risk.",
      },
      {
        projectId, towerId: tower3.id, month: 7, severity: "LOW", status: "RESOLVED",
        title: "Rebar shipment received — stock replenished",
        description: "The expedited Rebar Grade 60 order (OC-2026-0142) arrived from SteelSource Inc, bringing stock back to a healthy level. The Month 6 stock shortage is resolved.",
      },
      {
        projectId, towerId: null, month: 10, severity: "LOW", status: "RESOLVED",
        title: "Final walkthrough completed — all towers ready for handover",
        description: "All four towers passed final inspection and commissioning. Construction activities are complete across the project; remaining work is limited to landscaping and site punch-list items.",
      },
    ],
  });
  console.log("Created 8 incidents.");

  // --- Documents -------------------------------------------------------
  // Pre-existing, already-processed documents (demonstrate the "already in
  // the twin" state) plus the raw text is kept so the extraction pipeline
  // can be re-run live on them from the Document Intelligence screen.
  const documentDefs = [
    {
      type: "ACTA", title: "Acta de Comité de Obra — Torre 3 — Marzo",
      relatedTowerId: tower3.id,
      rawText: `ACTA DE COMITE DE OBRA
Proyecto: Meridian Towers
Fecha: 2026-03-18
Torre: Torre 3 - Meridian
Tema: Retraso en entrega de refuerzo (Rebar Grade 60)
Proveedor: SteelSource Inc
Descripcion: Se registra un retraso de 9 dias en la entrega programada de acero de refuerzo Grade 60 para la Torre 3, afectando la actividad de Estructura (Structural Frame). Se acuerda escalar el pedido con el proveedor y evaluar proveedores alternos para futuras entregas criticas.
Responsable: Direccion de Obra
Estado: Abierto`,
    },
    {
      type: "ORDEN", title: "Orden de Compra — Rebar Grade 60 — Refuerzo urgente",
      relatedTowerId: tower3.id,
      rawText: `ORDEN DE COMPRA
Numero: OC-2026-0142
Fecha: 2026-05-02
Proveedor: SteelSource Inc
Torre: Torre 3 - Meridian
Material: Rebar Grade 60
Cantidad: 40 ton
Monto: USD 3560000
Plazo de entrega: 21 dias
Nota: Pedido urgente para reponer stock critico antes de actividades estructurales pendientes.`,
    },
    {
      type: "FACTURA", title: "Factura — ConcreteWorks Ltd — Suministro Concreto Mes 4",
      relatedTowerId: null,
      rawText: `FACTURA
Numero: FAC-88213
Fecha: 2026-04-28
Proveedor: ConcreteWorks Ltd
Proyecto: Meridian Towers
Concepto: Suministro de concreto premezclado - Abril 2026
Cantidad: 2200 m3
Monto: USD 264000
Forma de pago: 30 dias`,
    },
    {
      type: "INFORME", title: "Informe Mensual de Avance — Mes 6",
      relatedTowerId: null,
      rawText: `INFORME MENSUAL DE AVANCE
Proyecto: Meridian Towers
Periodo: Mes 6
Fecha: 2026-06-30
Resumen: El proyecto avanza segun lo planeado en Torres 1, 2 y 4. La Torre 3 presenta una desviacion de cronograma originada por un retraso en la entrega de acero de refuerzo (Rebar Grade 60) durante el Mes 3, con impacto en cascada sobre las actividades de MEP y Fachada. El stock de Rebar Grade 60 se encuentra en estado critico.
Torre con mayor atencion requerida: Torre 3 - Meridian`,
    },
    {
      type: "ESPECIFICACION", title: "Especificacion Tecnica — Fachada Torre 3",
      relatedTowerId: tower3.id,
      rawText: `ESPECIFICACION TECNICA
Proyecto: Meridian Towers
Torre: Torre 3 - Meridian
Elemento: Fachada (Facade Installation)
Material: Sistema de muro cortina de vidrio y aluminio
Norma de referencia: ASTM E283 / E330
Fecha: 2026-02-10
Notas: Instalacion sujeta a finalizacion previa de estructura por piso segun secuencia ascendente.`,
    },
    {
      type: "ACTA", title: "Acta de Comité de Obra — Torre 1 — Enero",
      relatedTowerId: tower1.id,
      rawText: `ACTA DE COMITE DE OBRA
Proyecto: Meridian Towers
Fecha: 2026-01-30
Torre: Torre 1 - Aurora
Tema: Avance rutinario de excavacion y cimentacion
Descripcion: La Torre 1 avanza segun lo planeado. No se registran incidencias relevantes durante el periodo.
Responsable: Direccion de Obra
Estado: Cerrado`,
    },
  ] as const;

  for (const doc of documentDefs) {
    const extracted = extractDocument(doc.rawText);
    await prisma.document.create({
      data: {
        projectId,
        type: doc.type,
        title: doc.title,
        sourceFilename: `${doc.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.txt`,
        rawText: doc.rawText,
        extractedJson: JSON.stringify(extracted.fields),
        status: "VALIDATED",
        relatedTowerId: doc.relatedTowerId,
      },
    });
  }
  console.log(`Created ${documentDefs.length} documents.`);

  await prisma.auditLog.create({
    data: {
      projectId,
      action: "PROJECT_CREATED",
      actor: "system",
      summary: `Project "${PROJECT_NAME}" created with ${TOWER_CONFIG.length} towers and a $${(budgetPlannedCentsNum / 100).toLocaleString("en-US")} budget.`,
      detailJson: JSON.stringify({ towers: TOWER_CONFIG.length, budgetPlannedCents: budgetPlannedCentsNum, startDate: startDate.toISOString() }),
    },
  });

  console.log(`Seed complete. Project ID: ${projectId}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
