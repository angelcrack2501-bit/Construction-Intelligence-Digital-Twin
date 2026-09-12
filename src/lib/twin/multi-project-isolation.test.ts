import { describe, expect, it, beforeAll, afterAll } from "vitest";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";
import { createProject } from "./project-factory";
import { getFindings } from "./findings";
import { askProject } from "./copilot";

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
    const projectId = otherProjectId;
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
});
