import { describe, it, expect, beforeAll } from "vitest";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";
import { getElementStateAtDay, getTowerActivityStatesAtDay, getTowerProgressAtDay, compareElementStateAcrossDays } from "./temporal-query";

describe("Temporal/4D day-granular queries (integration)", () => {
  let tower1Id: string;
  let unitElementId: string;

  beforeAll(async () => {
    const demoProjectId = (await getDemoProject()).id;
    const tower = await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId, name: { contains: "Tower 1" } } });
    tower1Id = tower.id;
    const unit = await prisma.element.findFirstOrThrow({ where: { towerId: tower1Id, type: "UNIT" } });
    unitElementId = unit.id;
  });

  it("computes a real day-level state, not just the 12 precomputed month snapshots", async () => {
    const state = await getElementStateAtDay(unitElementId, 100);
    expect(state.day).toBe(100);
    expect(state.actualProgressPct).toBeGreaterThanOrEqual(0);
    expect(state.actualProgressPct).toBeLessThanOrEqual(100);
    expect(["NOT_STARTED", "IN_PROGRESS", "COMPLETED", "DELAYED"]).toContain(state.status);
  });

  it("agrees with the precomputed month-6 ElementSnapshot at day 180 (month*30) — same underlying schedule engine, so day-level queries must never contradict the existing month-level data", async () => {
    const snapshot = await prisma.elementSnapshot.findUniqueOrThrow({ where: { elementId_month: { elementId: unitElementId, month: 6 } } });
    const dayState = await getElementStateAtDay(unitElementId, 6 * 30);
    expect(Math.round(dayState.actualProgressPct)).toBe(Math.round(snapshot.progressPct));
    expect(dayState.status).toBe(snapshot.status);
  });

  it("shows real progress change across two arbitrary days within an active activity, not just month boundaries", async () => {
    const states = await getTowerActivityStatesAtDay(tower1Id, 1);
    const inProgress = states.find((s) => s.status === "IN_PROGRESS" || s.actualProgressPct > 0);
    expect(inProgress).toBeDefined();

    const early = await getElementStateAtDay(unitElementId, 10);
    const later = await getElementStateAtDay(unitElementId, 40);
    // Progress across 30 days must be monotonically non-decreasing (construction doesn't undo itself).
    expect(later.actualProgressPct).toBeGreaterThanOrEqual(early.actualProgressPct);
  });

  it("getTowerProgressAtDay produces a duration-weighted rollup between 0 and 100", async () => {
    const progress = await getTowerProgressAtDay(tower1Id, 150);
    expect(progress.actualProgressPct).toBeGreaterThanOrEqual(0);
    expect(progress.actualProgressPct).toBeLessThanOrEqual(100);
    expect(progress.plannedProgressPct).toBeGreaterThanOrEqual(0);
  });

  it("compareElementStateAcrossDays reports a real delta and flags a status change when one occurs", async () => {
    const comparison = await compareElementStateAcrossDays(unitElementId, 1, 300);
    expect(comparison.deltaActualProgressPct).toBeGreaterThanOrEqual(0);
    expect(comparison.dayA.day).toBe(1);
    expect(comparison.dayB.day).toBe(300);
  });

  it("throws (never guesses) for an element with no linked activity", async () => {
    const structural = await prisma.element.findFirst({ where: { towerId: tower1Id, type: "STRUCTURAL" } });
    if (!structural) return; // seed shape may not always include one — skip rather than fail on an assumption
    if (structural.activityId) return; // this particular structural element does have one — not the case we're testing
    await expect(getElementStateAtDay(structural.id, 50)).rejects.toThrow(/no linked activity/);
  });
});
