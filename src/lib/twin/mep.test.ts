import { describe, expect, it, beforeAll } from "vitest";
import { getMepSegmentsForTower } from "./mep";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";

/**
 * Integration tests against the seeded dev database (`npm run db:seed`).
 * Tower lookups are scoped to the demo project's id explicitly — a bare
 * `name: { contains: "Tower 1" } }` with no projectId filter previously
 * matched a DIFFERENT project's tower once more than one project existed in
 * the dev database (the exact class of cross-project leak this whole test
 * suite exists to catch, this time in the test itself).
 */
describe("getMepSegmentsForTower (integration)", () => {
  let tower1Id: string;
  let tower3Id: string;

  beforeAll(async () => {
    const demoProjectId = (await getDemoProject()).id;
    tower1Id = (await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId, name: { contains: "Tower 1" } } })).id;
    tower3Id = (await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId, name: { contains: "Tower 3" } } })).id;
  });

  it("underground mains are always fully installed, regardless of month", async () => {
    const atMonthZero = await getMepSegmentsForTower(tower1Id, 0);
    const main = atMonthZero.find((s) => s.segmentType === "UNDERGROUND_MAIN" && s.networkType === "ELECTRICAL");
    expect(main?.status).toBe("COMPLETED");
    expect(main?.progressPct).toBe(100);
  });

  it("floor conduit progress matches the MEP Rough-in schedule that also drives unit progress", async () => {
    const segments = await getMepSegmentsForTower(tower1Id, 6);
    const floor1Conduit = segments.find((s) => s.segmentType === "FLOOR_CONDUIT" && s.networkType === "ELECTRICAL" && s.floorLevel === 1);
    const floor12Conduit = segments.find((s) => s.segmentType === "FLOOR_CONDUIT" && s.networkType === "ELECTRICAL" && s.floorLevel === 12);
    // Bottom-up sequencing: floor 1's conduit should be further along than floor 12's at the same month.
    expect(floor1Conduit!.progressPct).toBeGreaterThan(floor12Conduit!.progressPct);
  });

  it("Tower 3's delayed schedule is reflected in its network progress too, not just its units", async () => {
    // Floor 1 saturates to 100% for every tower well before Month 6 (it's the
    // first floor-sliced, so even a 12-day slip doesn't stop it finishing) —
    // an upper floor, still mid-progress at Month 6, is where the delay shows.
    const tower1Segments = await getMepSegmentsForTower(tower1Id, 6);
    const tower3Segments = await getMepSegmentsForTower(tower3Id, 6);
    const t1Floor9 = tower1Segments.find((s) => s.segmentType === "FLOOR_CONDUIT" && s.networkType === "ELECTRICAL" && s.floorLevel === 9)!;
    const t3Floor9 = tower3Segments.find((s) => s.segmentType === "FLOOR_CONDUIT" && s.networkType === "ELECTRICAL" && s.floorLevel === 9)!;
    expect(t3Floor9.progressPct).toBeLessThan(t1Floor9.progressPct);
  });

  it("returns an empty array for a tower with no MEP segments seeded", async () => {
    const result = await getMepSegmentsForTower("nonexistent-tower-id", 6);
    expect(result).toEqual([]);
  });
});
