import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";
import { createProject } from "./project-factory";
import { getFindings } from "./findings";
import { askProject } from "./copilot";
import { requireId, MissingRequiredIdError } from "../db-safety";
import { createDesign } from "../design-engine/versioning";
import { createScenario } from "./scenario";

/**
 * Regression tests for real cross-project data leaks found and fixed while
 * adding multi-project support: several queries in findings.ts and
 * copilot.ts had no projectId filter at all, so with more than one project
 * in the database they would silently mix data across projects (e.g. a
 * second project's "Tower 3" could be matched by the demo project's
 * copilot, or a second project's delayed activities could show up in the
 * demo project's findings list).
 */
describe("multi-project data isolation (integration)", () => {
  let demoProjectId: string;
  let otherProjectId: string;

  beforeAll(async () => {
    demoProjectId = (await getDemoProject()).id;
    otherProjectId = await createProject({
      name: "Isolation Test Project",
      city: "Test City",
      towersCount: 1,
      floorsPerTower: 3,
      startDate: new Date("2026-01-01"),
      budgetPlannedCents: BigInt(100_000_00),
    });
  });

  afterAll(async () => {
    // Clean up the throwaway project so repeated test runs don't accumulate junk.
    //
    // GUARD, NOT DECORATION: if beforeAll fails/times out before assigning
    // otherProjectId, Vitest still runs this afterAll — and every Prisma
    // `deleteMany({ where: { projectId } })` below treats `projectId:
    // undefined` as "no filter on this field", i.e. it matches and deletes
    // EVERY ROW IN THE TABLE, not "none". That's not hypothetical: it
    // actually happened once (Sept 2026) when a slow beforeAll exceeded
    // Vitest's default 10s hook timeout, and this unguarded afterAll wiped
    // every Tower/Floor/Element/Activity/Room for BOTH real projects in the
    // shared dev database (recovered via `npm run db:seed` for the seeded
    // demo project; a separately-created project's generated data was not
    // recoverable). `requireId` (src/lib/db-safety.ts) is the hardening that
    // incident produced: it throws loudly instead of letting an undefined id
    // silently become "no filter" in the deleteMany calls below.
    const projectId = requireId(otherProjectId, "otherProjectId");
    await prisma.mepSegment.deleteMany({ where: { tower: { projectId } } });
    await prisma.elementSnapshot.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.room.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.unitFinishSelection.deleteMany({ where: { element: { floor: { tower: { projectId } } } } });
    await prisma.element.deleteMany({ where: { floor: { tower: { projectId } } } });
    await prisma.activitySnapshot.deleteMany({ where: { activity: { projectId } } });
    await prisma.activity.deleteMany({ where: { projectId } });
    await prisma.floor.deleteMany({ where: { tower: { projectId } } });
    await prisma.costLine.deleteMany({ where: { projectId } });
    await prisma.auditLog.deleteMany({ where: { projectId } });
    await prisma.tower.deleteMany({ where: { projectId } });
    await prisma.project.deleteMany({ where: { id: projectId } });
  });

  it("getFindings for the demo project never includes the other project's findings", async () => {
    const demoFindings = await getFindings(demoProjectId, 6);
    for (const f of demoFindings) {
      if (f.towerId) {
        const tower = await prisma.tower.findUniqueOrThrow({ where: { id: f.towerId } });
        expect(tower.projectId).toBe(demoProjectId);
      }
    }
  });

  it("getFindings for the fresh project returns only its own data (clean baseline, no delays)", async () => {
    const otherFindings = await getFindings(otherProjectId, 6);
    for (const f of otherFindings) {
      if (f.towerId) {
        const tower = await prisma.tower.findUniqueOrThrow({ where: { id: f.towerId } });
        expect(tower.projectId).toBe(otherProjectId);
      }
    }
  });

  it("askProject scopes 'Tower 1' lookups to the given project, not any project with a matching tower name", async () => {
    const demoAnswer = await askProject(demoProjectId, "What is happening with Tower 1?", 6);
    const otherAnswer = await askProject(otherProjectId, "What is happening with Tower 1?", 6);
    expect(demoAnswer.matchedIntent).toBe("TOWER_STATUS");
    expect(otherAnswer.matchedIntent).toBe("TOWER_STATUS");
    expect(demoAnswer.relatedTowerId).not.toBe(otherAnswer.relatedTowerId);
  });

  it("deleting the fresh project's data never touches the demo project's Design/Scenario rows (write isolation, not just read isolation)", async () => {
    const demoTower = await prisma.tower.findFirstOrThrow({ where: { projectId: demoProjectId } });
    const otherTower = await prisma.tower.findFirstOrThrow({ where: { projectId: otherProjectId } });

    const demoDesign = await createDesign(demoProjectId, {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Isolation guard — demo project" },
      components: [],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      behaviors: [],
      metadata: {},
    });
    const demoScenario = await createScenario({ projectId: demoProjectId, towerId: demoTower.id, name: "Isolation guard — demo", extraDelayDays: 3, month: 6 });
    const otherScenario = await createScenario({ projectId: otherProjectId, towerId: otherTower.id, name: "Isolation guard — other", extraDelayDays: 3, month: 6 });

    // Simulates cleaning up ONLY the fresh project's scenarios — a real
    // multi-row deleteMany, exactly the shape that caused the incident.
    await prisma.scenario.deleteMany({ where: { projectId: requireId(otherProjectId, "otherProjectId") } });

    const demoDesignStillExists = await prisma.design.findUnique({ where: { id: demoDesign.id } });
    const demoScenarioStillExists = await prisma.scenario.findUnique({ where: { id: demoScenario.id } });
    const otherScenarioGone = await prisma.scenario.findUnique({ where: { id: otherScenario.id } });

    expect(demoDesignStillExists).not.toBeNull();
    expect(demoScenarioStillExists).not.toBeNull();
    expect(otherScenarioGone).toBeNull();

    await prisma.design.delete({ where: { id: demoDesign.id } });
    await prisma.scenario.delete({ where: { id: demoScenario.id } });
  });

  it("requireId refuses to run the exact deleteMany pattern that caused the incident when the id is missing", () => {
    let neverAssigned: string | undefined;
    expect(() => requireId(neverAssigned, "otherProjectId")).toThrow(MissingRequiredIdError);
  });
});
