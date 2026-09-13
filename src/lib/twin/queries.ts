import { prisma } from "../prisma";
import { getMepSegmentsForTower } from "./mep";

export interface TowerRollup {
  id: string;
  name: string;
  floorsCount: number;
  unitsPerFloor: number;
  sortOrder: number;
  plannedProgressPct: number;
  actualProgressPct: number;
  budgetPlannedCents: number;
  budgetActualCents: number;
  openIncidentCount: number;
  criticalOrHighIncidentCount: number;
}

export interface ProjectSnapshot {
  project: {
    id: string;
    name: string;
    code: string;
    description: string;
    city: string;
    startDate: Date;
    plannedEndDate: Date;
    budgetPlannedCentsTotal: number;
    currency: string;
    currentMonth: number;
  };
  month: number;
  overall: {
    plannedProgressPct: number;
    actualProgressPct: number;
    budgetPlannedCents: number;
    budgetActualCents: number;
  };
  towers: TowerRollup[];
}

/** Weighted (by planned duration) average of an Activity[] snapshot at `month`. */
async function computeTowerActivityProgress(towerId: string, month: number) {
  const activities = await prisma.activity.findMany({
    where: { towerId },
    include: { snapshots: { where: { month } } },
  });
  let plannedSum = 0;
  let actualSum = 0;
  let weightSum = 0;
  for (const a of activities) {
    const snap = a.snapshots[0];
    if (!snap) continue;
    weightSum += a.plannedDurationDays;
    plannedSum += snap.plannedProgressPct * a.plannedDurationDays;
    actualSum += snap.actualProgressPct * a.plannedDurationDays;
  }
  return {
    plannedProgressPct: weightSum > 0 ? plannedSum / weightSum : 0,
    actualProgressPct: weightSum > 0 ? actualSum / weightSum : 0,
  };
}

export async function getProjectSnapshot(projectId: string, month: number): Promise<ProjectSnapshot> {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  const towers = await prisma.tower.findMany({ where: { projectId: project.id }, orderBy: { sortOrder: "asc" } });

  const towerRollups: TowerRollup[] = [];
  let overallPlanned = 0;
  let overallActual = 0;
  let overallBudgetPlanned = 0;
  let overallBudgetActual = 0;

  for (const tower of towers) {
    const progress = await computeTowerActivityProgress(tower.id, month);
    const costLines = await prisma.costLine.findMany({ where: { towerId: tower.id, month } });
    const budgetPlannedCents = costLines.reduce((sum, c) => sum + c.plannedCents, 0);
    const budgetActualCents = costLines.reduce((sum, c) => sum + c.actualCents, 0);
    const incidents = await prisma.incident.findMany({ where: { towerId: tower.id, month: { lte: month } } });

    towerRollups.push({
      id: tower.id,
      name: tower.name,
      floorsCount: tower.floorsCount,
      unitsPerFloor: tower.unitsPerFloor,
      sortOrder: tower.sortOrder,
      plannedProgressPct: progress.plannedProgressPct,
      actualProgressPct: progress.actualProgressPct,
      budgetPlannedCents,
      budgetActualCents,
      openIncidentCount: incidents.filter((i) => i.status === "OPEN").length,
      criticalOrHighIncidentCount: incidents.filter((i) => i.severity === "CRITICAL" || i.severity === "HIGH").length,
    });

    overallPlanned += progress.plannedProgressPct;
    overallActual += progress.actualProgressPct;
    overallBudgetPlanned += budgetPlannedCents;
    overallBudgetActual += budgetActualCents;
  }

  const projectLevelCosts = await prisma.costLine.findMany({ where: { projectId: project.id, towerId: null, month } });
  overallBudgetPlanned += projectLevelCosts.reduce((sum, c) => sum + c.plannedCents, 0);
  overallBudgetActual += projectLevelCosts.reduce((sum, c) => sum + c.actualCents, 0);

  return {
    project: {
      id: project.id,
      name: project.name,
      code: project.code,
      description: project.description,
      city: project.city,
      startDate: project.startDate,
      plannedEndDate: project.plannedEndDate,
      budgetPlannedCentsTotal: Number(project.budgetPlannedCents),
      currency: project.currency,
      currentMonth: project.currentMonth,
    },
    month,
    overall: {
      plannedProgressPct: towers.length ? overallPlanned / towers.length : 0,
      actualProgressPct: towers.length ? overallActual / towers.length : 0,
      budgetPlannedCents: overallBudgetPlanned,
      budgetActualCents: overallBudgetActual,
    },
    towers: towerRollups,
  };
}

export interface FloorRollup {
  id: string;
  level: number;
  name: string;
  actualProgressPct: number;
  status: string;
}

export interface TowerDetail {
  id: string;
  name: string;
  floorsCount: number;
  unitsPerFloor: number;
  plannedProgressPct: number;
  actualProgressPct: number;
  budgetPlannedCents: number;
  budgetActualCents: number;
  floors: FloorRollup[];
  activities: Array<{
    id: string;
    name: string;
    category: string;
    status: string;
    plannedProgressPct: number;
    actualProgressPct: number;
    delayDays: number;
    plannedStartDay: number;
    plannedDurationDays: number;
    predecessorActivityId: string | null;
  }>;
  incidents: Array<{ id: string; month: number; severity: string; title: string; description: string; status: string }>;
  documents: Array<{ id: string; type: string; title: string; status: string }>;
}

export async function getTowerDetail(towerId: string, month: number): Promise<TowerDetail> {
  const tower = await prisma.tower.findUniqueOrThrow({ where: { id: towerId } });
  const progress = await computeTowerActivityProgress(towerId, month);
  const costLines = await prisma.costLine.findMany({ where: { towerId, month } });

  const floors = await prisma.floor.findMany({ where: { towerId }, orderBy: { level: "asc" } });
  const floorRollups: FloorRollup[] = [];
  for (const floor of floors) {
    const elements = await prisma.element.findMany({
      where: { floorId: floor.id, type: "UNIT" },
      include: { snapshots: { where: { month } } },
    });
    const withSnap = elements.filter((e) => e.snapshots[0]);
    const avg = withSnap.length ? withSnap.reduce((s, e) => s + e.snapshots[0].progressPct, 0) / withSnap.length : 0;
    const anyDelayed = withSnap.some((e) => e.snapshots[0].status === "DELAYED");
    floorRollups.push({
      id: floor.id,
      level: floor.level,
      name: floor.name,
      actualProgressPct: avg,
      status: anyDelayed ? "DELAYED" : avg >= 100 ? "COMPLETED" : avg > 0 ? "IN_PROGRESS" : "NOT_STARTED",
    });
  }

  const activities = await prisma.activity.findMany({
    where: { towerId },
    include: { snapshots: { where: { month } } },
    orderBy: { plannedStartDay: "asc" },
  });

  const incidents = await prisma.incident.findMany({ where: { towerId, month: { lte: month } }, orderBy: { month: "desc" } });
  const documents = await prisma.document.findMany({ where: { relatedTowerId: towerId } });

  return {
    id: tower.id,
    name: tower.name,
    floorsCount: tower.floorsCount,
    unitsPerFloor: tower.unitsPerFloor,
    plannedProgressPct: progress.plannedProgressPct,
    actualProgressPct: progress.actualProgressPct,
    budgetPlannedCents: costLines.reduce((s, c) => s + c.plannedCents, 0),
    budgetActualCents: costLines.reduce((s, c) => s + c.actualCents, 0),
    floors: floorRollups,
    activities: activities.map((a) => ({
      id: a.id,
      name: a.name,
      category: a.category,
      status: a.snapshots[0]?.status ?? "NOT_STARTED",
      plannedProgressPct: a.snapshots[0]?.plannedProgressPct ?? 0,
      actualProgressPct: a.snapshots[0]?.actualProgressPct ?? 0,
      delayDays: a.snapshots[0]?.delayDays ?? 0,
      plannedStartDay: a.plannedStartDay,
      plannedDurationDays: a.plannedDurationDays,
      predecessorActivityId: a.predecessorActivityId,
    })),
    incidents: incidents.map((i) => ({ id: i.id, month: i.month, severity: i.severity, title: i.title, description: i.description, status: i.status })),
    documents: documents.map((d) => ({ id: d.id, type: d.type, title: d.title, status: d.status })),
  };
}

export interface ElementDetail {
  id: string;
  code: string;
  name: string;
  type: string;
  location: string;
  floorName: string;
  towerName: string;
  areaM2: number | null;
  primaryMaterial: string;
  plannedQuantity: number;
  quantityUnit: string;
  status: string;
  progressPct: number;
  activity: { id: string; name: string; category: string } | null;
  prerequisite: { id: string; name: string; status: string } | null;
  nextActivity: { id: string; name: string; status: string } | null;
  relatedDocuments: Array<{ id: string; type: string; title: string }>;
  /** Real MEP conduit status for this element's own floor — same schedule-derived data as the 3D MEP layer, not a separately invented number. Null when this floor has no MEP segments seeded (e.g. a non-UNIT element like the foundation/core). */
  mepLayers: {
    electrical: { status: string; progressPct: number } | null;
    hydro: { status: string; progressPct: number } | null;
  };
}

export async function getElementDetail(elementId: string, month: number): Promise<ElementDetail> {
  const element = await prisma.element.findUniqueOrThrow({
    where: { id: elementId },
    include: {
      floor: { include: { tower: true } },
      activity: { include: { predecessor: { include: { snapshots: { where: { month } } } }, snapshots: { where: { month } } } },
      snapshots: { where: { month } },
      documents: true,
    },
  });

  let nextActivity: { id: string; name: string; status: string } | null = null;
  if (element.activityId) {
    const successor = await prisma.activity.findFirst({
      where: { predecessorActivityId: element.activityId },
      include: { snapshots: { where: { month } } },
    });
    if (successor) {
      nextActivity = { id: successor.id, name: successor.name, status: successor.snapshots[0]?.status ?? "NOT_STARTED" };
    }
  }

  const snap = element.snapshots[0];

  // Real MEP conduit status for this element's own floor — the same schedule-derived
  // segments the 3D MEP layers already show, looked up by floor level, not re-invented here.
  const mepSegments = await getMepSegmentsForTower(element.floor.tower.id, month);
  const floorConduit = (networkType: "ELECTRICAL" | "HYDROSANITARY") =>
    mepSegments.find((s) => s.networkType === networkType && s.segmentType === "FLOOR_CONDUIT" && s.floorLevel === element.floor.level);
  const electricalConduit = floorConduit("ELECTRICAL");
  const hydroConduit = floorConduit("HYDROSANITARY");

  return {
    id: element.id,
    code: element.code,
    name: element.name,
    type: element.type,
    location: `${element.floor.tower.name} / ${element.floor.name}`,
    floorName: element.floor.name,
    towerName: element.floor.tower.name,
    areaM2: element.areaM2,
    primaryMaterial: element.primaryMaterial,
    plannedQuantity: element.plannedQuantity,
    quantityUnit: element.quantityUnit,
    status: snap?.status ?? "NOT_STARTED",
    progressPct: snap?.progressPct ?? 0,
    activity: element.activity ? { id: element.activity.id, name: element.activity.name, category: element.activity.category } : null,
    prerequisite: element.activity?.predecessor
      ? { id: element.activity.predecessor.id, name: element.activity.predecessor.name, status: element.activity.predecessor.snapshots[0]?.status ?? "NOT_STARTED" }
      : null,
    nextActivity,
    relatedDocuments: element.documents.map((d) => ({ id: d.id, type: d.type, title: d.title })),
    mepLayers: {
      electrical: electricalConduit ? { status: electricalConduit.status, progressPct: electricalConduit.progressPct } : null,
      hydro: hydroConduit ? { status: hydroConduit.status, progressPct: hydroConduit.progressPct } : null,
    },
  };
}

export interface TwinCell {
  id: string;
  code: string;
  name: string;
  type: string;
  progressPct: number;
  status: string;
}

export interface TwinFloorModel {
  id: string;
  level: number;
  name: string;
  actualProgressPct: number;
  status: string;
  cells: TwinCell[];
}

export interface TwinTowerModel {
  id: string;
  name: string;
  floorsCount: number;
  unitsPerFloor: number;
  foundation: TwinCell | null;
  core: TwinCell | null;
  floors: TwinFloorModel[];
}

/** Shapes one tower's elements into a layout-ready structure for the 3D scene. */
export async function getTowerTwinModel(towerId: string, month: number): Promise<TwinTowerModel> {
  const tower = await prisma.tower.findUniqueOrThrow({ where: { id: towerId } });
  const floors = await prisma.floor.findMany({ where: { towerId }, orderBy: { level: "asc" } });
  const elements = await prisma.element.findMany({
    where: { towerId },
    include: { snapshots: { where: { month } } },
  });

  const toCell = (e: (typeof elements)[number]): TwinCell => ({
    id: e.id,
    code: e.code,
    name: e.name,
    type: e.type,
    progressPct: e.snapshots[0]?.progressPct ?? 0,
    status: e.snapshots[0]?.status ?? "NOT_STARTED",
  });

  const foundationEl = elements.find((e) => e.code.endsWith("-FOUNDATION"));
  const coreEl = elements.find((e) => e.code.endsWith("-CORE"));

  const floorModels: TwinFloorModel[] = floors.map((floor) => {
    const cells = elements.filter((e) => e.floorId === floor.id && e.type !== "STRUCTURAL").map(toCell);
    const units = cells.filter((c) => c.type === "UNIT");
    const avg = units.length ? units.reduce((s, c) => s + c.progressPct, 0) / units.length : 0;
    const anyDelayed = units.some((c) => c.status === "DELAYED");
    return {
      id: floor.id,
      level: floor.level,
      name: floor.name,
      actualProgressPct: avg,
      status: anyDelayed ? "DELAYED" : avg >= 100 ? "COMPLETED" : avg > 0 ? "IN_PROGRESS" : "NOT_STARTED",
      cells,
    };
  });

  return {
    id: tower.id,
    name: tower.name,
    floorsCount: tower.floorsCount,
    unitsPerFloor: tower.unitsPerFloor,
    foundation: foundationEl ? toCell(foundationEl) : null,
    core: coreEl ? toCell(coreEl) : null,
    floors: floorModels,
  };
}

export interface FloorDetail {
  id: string;
  level: number;
  name: string;
  towerId: string;
  towerName: string;
  actualProgressPct: number;
  status: string;
  cells: TwinCell[];
}

export async function getFloorDetail(floorId: string, month: number): Promise<FloorDetail> {
  const floor = await prisma.floor.findUniqueOrThrow({ where: { id: floorId }, include: { tower: true } });
  const elements = await prisma.element.findMany({
    where: { floorId, type: { not: "STRUCTURAL" } },
    include: { snapshots: { where: { month } } },
  });
  const cells: TwinCell[] = elements.map((e) => ({
    id: e.id,
    code: e.code,
    name: e.name,
    type: e.type,
    progressPct: e.snapshots[0]?.progressPct ?? 0,
    status: e.snapshots[0]?.status ?? "NOT_STARTED",
  }));
  const units = cells.filter((c) => c.type === "UNIT");
  const avg = units.length ? units.reduce((s, c) => s + c.progressPct, 0) / units.length : 0;
  return {
    id: floor.id,
    level: floor.level,
    name: floor.name,
    towerId: floor.towerId,
    towerName: floor.tower.name,
    actualProgressPct: avg,
    status: units.some((c) => c.status === "DELAYED") ? "DELAYED" : avg >= 100 ? "COMPLETED" : avg > 0 ? "IN_PROGRESS" : "NOT_STARTED",
    cells,
  };
}
