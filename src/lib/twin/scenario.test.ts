import { describe, expect, it, beforeAll, afterEach } from "vitest";
import { prisma } from "../prisma";
import { createScenario, listScenariosForProject, deleteScenario, compareScenarios } from "./scenario";
import { getDemoProject } from "./demo-project";
import { createDesign } from "../design-engine/versioning";

/**
 * Integration tests against the actual seeded dev database (run `npm run
 * db:seed` first) — same pattern as simulation.test.ts. Every scenario this
 * suite creates is deleted in afterEach so repeated test runs don't
 * accumulate rows in the shared dev database.
 */
describe("Scenario Engine (integration)", () => {
  let projectId: string;
  let tower3Id: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    const demoProject = await getDemoProject();
    projectId = demoProject.id;
    const tower = await prisma.tower.findFirstOrThrow({ where: { projectId, name: { contains: "Tower 3" } } });
    tower3Id = tower.id;
  });

  afterEach(async () => {
    while (createdIds.length) {
      const id = createdIds.pop()!;
      await prisma.scenario.delete({ where: { id } }).catch(() => {});
    }
  });

  it("persists a named scenario with its computed result frozen at creation time", async () => {
    const scenario = await createScenario({
      projectId,
      towerId: tower3Id,
      name: "Rebar shortage +15d",
      description: "Test scenario",
      extraDelayDays: 15,
      month: 6,
    });
    createdIds.push(scenario.id);

    expect(scenario.name).toBe("Rebar shortage +15d");
    expect(scenario.result.isSimulation).toBe(true);
    expect(scenario.result.simulated.projectedCompletionDay - scenario.result.baseline.projectedCompletionDay).toBe(15);

    // Survives a fresh read from the database (proves it's actually persisted, not just returned in-memory).
    const row = await prisma.scenario.findUniqueOrThrow({ where: { id: scenario.id } });
    expect(row.name).toBe("Rebar shortage +15d");
    expect(JSON.parse(row.resultJson).isSimulation).toBe(true);
  });

  it("lists saved scenarios for a project, most recent first", async () => {
    const first = await createScenario({ projectId, towerId: tower3Id, name: "Scenario A", extraDelayDays: 5, month: 6 });
    createdIds.push(first.id);
    const second = await createScenario({ projectId, towerId: tower3Id, name: "Scenario B", extraDelayDays: 10, month: 6 });
    createdIds.push(second.id);

    const list = await listScenariosForProject(projectId);
    const ids = list.map((s) => s.id);
    expect(ids.indexOf(second.id)).toBeLessThan(ids.indexOf(first.id));
  });

  it("deletes a scenario", async () => {
    const scenario = await createScenario({ projectId, towerId: tower3Id, name: "Throwaway", extraDelayDays: 3, month: 6 });
    await deleteScenario(scenario.id);
    await expect(prisma.scenario.findUniqueOrThrow({ where: { id: scenario.id } })).rejects.toThrow();
  });

  it("compares saved scenarios against the tower's current real baseline, not a stale cached one", async () => {
    const small = await createScenario({ projectId, towerId: tower3Id, name: "Small delay", extraDelayDays: 5, month: 6 });
    createdIds.push(small.id);
    const large = await createScenario({ projectId, towerId: tower3Id, name: "Large delay", extraDelayDays: 20, month: 6 });
    createdIds.push(large.id);

    const comparison = await compareScenarios(tower3Id, [small.id, large.id], 6);
    const bySmall = comparison.scenarios.find((s) => s.id === small.id)!;
    const byLarge = comparison.scenarios.find((s) => s.id === large.id)!;

    expect(bySmall.deltaFromCurrentBaselineDays).toBe(5);
    expect(byLarge.deltaFromCurrentBaselineDays).toBe(20);
    expect(byLarge.completionDay).toBeGreaterThan(bySmall.completionDay);
  });

  it("Fase 11: a scenario can optionally link to a Design ('what if we build according to this design')", async () => {
    const design = await createDesign(projectId, {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Scenario-linked design" },
      components: [],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      behaviors: [],
      metadata: {},
    });

    const scenario = await createScenario({ projectId, towerId: tower3Id, name: "Linked scenario", extraDelayDays: 5, month: 6, designId: design.id });
    createdIds.push(scenario.id);

    expect(scenario.designId).toBe(design.id);
    const [reloaded] = await listScenariosForProject(projectId).then((all) => all.filter((s) => s.id === scenario.id));
    expect(reloaded.designId).toBe(design.id);

    await prisma.design.delete({ where: { id: design.id } });
  });

  it("a scenario with no designId round-trips as null, not undefined or a crash", async () => {
    const scenario = await createScenario({ projectId, towerId: tower3Id, name: "Unlinked scenario", extraDelayDays: 5, month: 6 });
    createdIds.push(scenario.id);
    expect(scenario.designId).toBeNull();
  });
});
