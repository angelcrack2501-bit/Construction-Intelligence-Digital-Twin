import { describe, expect, it, beforeAll } from "vitest";
import { prisma } from "../prisma";
import { simulateTowerDelay } from "./simulation";
import { getDemoProject } from "./demo-project";

/**
 * Integration tests against the actual seeded dev database (run `npm run
 * db:seed` first). These exist specifically as regression tests for two real
 * bugs caught during manual verification:
 *  1. The extra delay was added to the wrong reference point, so "delay by
 *     N days" could shift completion by less than N days when the target
 *     was already cascade-delayed.
 *  2. Tower completion picked an arbitrary leaf activity in the dependency
 *     graph instead of the latest-finishing one, understating the impact.
 */
describe("simulateTowerDelay (integration)", () => {
  let tower3Id: string;

  beforeAll(async () => {
    // Scoped to the demo project's id — a bare name match risks hitting a
    // different project's identically-named tower once more than one
    // project exists in the dev database.
    const demoProjectId = (await getDemoProject()).id;
    const tower = await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId, name: { contains: "Tower 3" } } });
    tower3Id = tower.id;
  });

  it("shifts the tower's completion by exactly the requested extra delay", async () => {
    const result = await simulateTowerDelay(tower3Id, 15, 6);
    const shift = result.simulated.projectedCompletionDay - result.baseline.projectedCompletionDay;
    expect(shift).toBe(15);
  });

  it("marks the true latest-finishing leaf activity as affected, not just any leaf", async () => {
    const result = await simulateTowerDelay(tower3Id, 15, 6);
    const names = result.affectedActivities.map((a) => a.name);
    expect(names).toContain("Final Finishes & Commissioning");
  });

  it("always reports isSimulation: true and a non-empty narrative", async () => {
    const result = await simulateTowerDelay(tower3Id, 5, 6);
    expect(result.isSimulation).toBe(true);
    expect(result.narrative.length).toBeGreaterThan(0);
  });

  it("scales the shift proportionally with the requested delay", async () => {
    const small = await simulateTowerDelay(tower3Id, 5, 6);
    const large = await simulateTowerDelay(tower3Id, 20, 6);
    const smallShift = small.simulated.projectedCompletionDay - small.baseline.projectedCompletionDay;
    const largeShift = large.simulated.projectedCompletionDay - large.baseline.projectedCompletionDay;
    expect(largeShift).toBeGreaterThan(smallShift);
  });
});
