/**
 * Project Intelligence engine — deterministic, evidence-cited findings.
 *
 * Every finding here is derived directly from queried rows (never invented)
 * and carries the raw numbers used to reach its conclusion, so a finding can
 * always be traced back to "where did this come from" (brief Section 9).
 */
import { prisma } from "../prisma";
import { getProjectOrThrow } from "./demo-project";
import { getProjectSnapshot } from "./queries";
import type { Finding } from "./types";
import { formatCents } from "./format";

const SCHEDULE_DEVIATION_MEDIUM_PT = 3;
const SCHEDULE_DEVIATION_HIGH_PT = 6;
const COST_OVERRUN_MEDIUM_PCT = 0.05;
const COST_OVERRUN_HIGH_PCT = 0.1;
const UPCOMING_WINDOW_DAYS = 30;

export async function getFindings(projectId: string, month: number): Promise<Finding[]> {
  const findings: Finding[] = [];
  const project = await getProjectOrThrow(projectId);
  const snapshot = await getProjectSnapshot(projectId, month);
  const day = month * 30;

  // --- Schedule deviations, per tower --------------------------------
  for (const tower of snapshot.towers) {
    const gap = tower.plannedProgressPct - tower.actualProgressPct;
    if (gap >= SCHEDULE_DEVIATION_MEDIUM_PT) {
      findings.push({
        id: `schedule-${tower.id}`,
        title: `${tower.name} has a schedule deviation`,
        severity: gap >= SCHEDULE_DEVIATION_HIGH_PT ? "HIGH" : "MEDIUM",
        category: "SCHEDULE",
        explanation: `${tower.name} is tracking ${gap.toFixed(1)} points behind its planned schedule as of Month ${month}.`,
        evidence: {
          plannedProgressPct: Number(tower.plannedProgressPct.toFixed(1)),
          actualProgressPct: Number(tower.actualProgressPct.toFixed(1)),
          gapPoints: Number(gap.toFixed(1)),
          month,
        },
        source: `Activity snapshots for ${tower.name}, Month ${month}`,
        towerId: tower.id,
        towerName: tower.name,
      });
    }
  }

  // --- Delayed activities (any tower) --------------------------------
  const delayedActivities = await prisma.activity.findMany({
    where: { projectId, snapshots: { some: { month, status: "DELAYED" } } },
    include: { snapshots: { where: { month } }, tower: true },
  });
  for (const a of delayedActivities) {
    const snap = a.snapshots[0];
    findings.push({
      id: `activity-delay-${a.id}`,
      title: `${a.name} is delayed on ${a.tower.name}`,
      severity: snap.actualProgressPct < snap.plannedProgressPct - 20 ? "HIGH" : "MEDIUM",
      category: "SCHEDULE",
      explanation: `${a.name} on ${a.tower.name} is at ${snap.actualProgressPct.toFixed(1)}% actual progress vs. ${snap.plannedProgressPct.toFixed(1)}% planned, a slip of ${snap.delayDays} day(s) from its original start.`,
      evidence: {
        plannedProgressPct: snap.plannedProgressPct,
        actualProgressPct: snap.actualProgressPct,
        delayDays: snap.delayDays,
        month,
      },
      source: `Activity "${a.name}" snapshot, Month ${month}`,
      towerId: a.towerId,
      towerName: a.tower.name,
    });
  }

  // --- Critical materials --------------------------------------------
  const criticalMaterials = await prisma.material.findMany({
    where: { projectId, snapshots: { some: { month, status: { in: ["CRITICAL", "LOW"] } } } },
    include: { snapshots: { where: { month } }, supplier: true },
  });
  for (const m of criticalMaterials) {
    const snap = m.snapshots[0];
    findings.push({
      id: `material-${m.id}`,
      title: `${m.name} is ${snap.status === "CRITICAL" ? "critical" : "running low"}`,
      severity: snap.status === "CRITICAL" ? "HIGH" : "MEDIUM",
      category: "MATERIAL",
      explanation: `${m.name} has ${snap.stockQty} ${m.unit} on hand${m.supplier ? ` against a ${m.supplier.leadTimeDays}-day lead time from ${m.supplier.name}` : ""}, against ${snap.plannedQty} ${m.unit} planned consumption to date.`,
      evidence: {
        stockQty: snap.stockQty,
        plannedQty: snap.plannedQty,
        actualQty: snap.actualQty,
        unit: m.unit,
        supplierLeadTimeDays: m.supplier?.leadTimeDays ?? null,
        supplierReliabilityScore: m.supplier?.reliabilityScore ?? null,
        month,
      },
      source: `Material "${m.name}" snapshot, Month ${month}`,
    });
  }

  // --- Cost overruns, per tower/category ------------------------------
  const overrunCostLines = await prisma.costLine.findMany({ where: { projectId, month, towerId: { not: null } }, include: { tower: true } });
  for (const c of overrunCostLines) {
    if (c.plannedCents <= 0) continue;
    const overrunPct = (c.actualCents - c.plannedCents) / c.plannedCents;
    if (overrunPct >= COST_OVERRUN_MEDIUM_PCT) {
      findings.push({
        id: `cost-${c.id}`,
        title: `${c.category} costs are over budget on ${c.tower?.name}`,
        severity: overrunPct >= COST_OVERRUN_HIGH_PCT ? "HIGH" : "MEDIUM",
        category: "COST",
        explanation: `${c.category} spend on ${c.tower?.name} is $${formatCents(c.actualCents)} against a planned $${formatCents(c.plannedCents)}, a ${(overrunPct * 100).toFixed(1)}% overrun as of Month ${month}.`,
        evidence: {
          plannedCents: c.plannedCents,
          actualCents: c.actualCents,
          overrunPct: Number((overrunPct * 100).toFixed(1)),
          category: c.category,
          month,
        },
        source: `Cost line "${c.category}" for ${c.tower?.name}, Month ${month}`,
        towerId: c.towerId ?? undefined,
        towerName: c.tower?.name,
      });
    }
  }

  // --- Upcoming activities (not started, starting soon) ---------------
  const upcoming = await prisma.activity.findMany({
    where: {
      projectId,
      plannedStartDay: { gt: day, lte: day + UPCOMING_WINDOW_DAYS },
      snapshots: { some: { month, status: "NOT_STARTED" } },
    },
    include: { tower: true },
  });
  for (const a of upcoming) {
    findings.push({
      id: `upcoming-${a.id}`,
      title: `${a.name} starts soon on ${a.tower.name}`,
      severity: "LOW",
      category: "SCHEDULE",
      explanation: `${a.name} on ${a.tower.name} is planned to start on day ${a.plannedStartDay} (${a.plannedStartDay - day} day(s) from Month ${month}).`,
      evidence: { plannedStartDay: a.plannedStartDay, daysFromNow: a.plannedStartDay - day, month },
      source: `Activity "${a.name}" schedule`,
      towerId: a.towerId,
      towerName: a.tower.name,
    });
  }

  // --- Open high/critical incidents ------------------------------------
  const incidents = await prisma.incident.findMany({
    where: { projectId: project.id, month: { lte: month }, status: "OPEN", severity: { in: ["HIGH", "CRITICAL"] } },
    include: { tower: true },
  });
  for (const i of incidents) {
    findings.push({
      id: `incident-${i.id}`,
      title: i.title,
      severity: i.severity as Finding["severity"],
      category: "QUALITY",
      explanation: i.description,
      evidence: { month: i.month, status: i.status, severity: i.severity },
      source: `Incident log, Month ${i.month}`,
      towerId: i.towerId ?? undefined,
      towerName: i.tower?.name,
    });
  }

  const severityRank: Record<Finding["severity"], number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
  findings.sort((a, b) => severityRank[b.severity] - severityRank[a.severity]);
  return findings;
}
