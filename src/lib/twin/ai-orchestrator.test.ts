import { describe, it, expect, beforeAll, afterEach } from "vitest";
import { prisma } from "../prisma";
import { getDemoProject } from "./demo-project";
import { DeterministicOrchestrator } from "./ai-orchestrator";
import { createDesign, approveDesign } from "../design-engine/versioning";

/**
 * Integration tests for the REAL orchestrator implementation (Fase 14) —
 * proves it actually executes domain functions (createDesign/reviseDesign),
 * never just returns a canned string, and that its APPROVED/REJECTED guard
 * genuinely blocks a mutation rather than only warning about it.
 */
describe("DeterministicOrchestrator (integration)", () => {
  let projectId: string;
  const orchestrator = new DeterministicOrchestrator();
  const createdDesignIds: string[] = [];

  beforeAll(async () => {
    projectId = (await getDemoProject()).id;
  });

  afterEach(async () => {
    while (createdDesignIds.length) {
      const id = createdDesignIds.pop()!;
      await prisma.design.delete({ where: { id } }).catch(() => {});
    }
  });

  it("routes a design-creation sentence to createDesign() and returns a real, persisted design as a tool call", async () => {
    const result = await orchestrator.handle({ question: "Quiero un apartamento de 2 habitaciones en 7x10 metros", projectId, month: 6 });
    expect(result.source).toBe("deterministic");
    const call = result.toolCalls.find((t) => t.tool === "create_design")!;
    expect(call).toBeDefined();
    const designId = call.input.designId as string;
    createdDesignIds.push(designId);

    const row = await prisma.design.findUniqueOrThrow({ where: { id: designId } });
    expect(row.status).toBe("DRAFT");
    expect(row.version).toBe(1);
  });

  it("Fase 31 — restates the same creation as a structured WorldCommand (intent/target/operation/scope/version/result)", async () => {
    const result = await orchestrator.handle({ question: "Quiero un apartamento de 3 habitaciones en 9x11 metros", projectId, month: 6 });
    const call = result.toolCalls.find((t) => t.tool === "create_design")!;
    createdDesignIds.push(call.input.designId as string);

    expect(result.worldCommands).toHaveLength(1);
    const cmd = result.worldCommands[0];
    expect(cmd.intent).toBe("create_design");
    expect(cmd.target).toBe(call.input.designId);
    expect(cmd.operation).toBe("create");
    expect(cmd.scope).toBe("design");
    expect(cmd.version).toBe(1);
    expect(cmd.result).toBe("ok");
  });

  it("routes a revision sentence (with designId in context) to reviseDesign() and creates a real new version", async () => {
    const design = await createDesign(projectId, {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Orchestrator test" },
      components: [{ id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } }],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      behaviors: [],
      metadata: {},
    });
    createdDesignIds.push(design.id);

    const result = await orchestrator.handle({ question: "Haz la sala más grande", projectId, month: 6, designId: design.id });
    const call = result.toolCalls.find((t) => t.tool === "revise_design")!;
    expect(call).toBeDefined();
    const newVersionId = call.input.newVersionId as string;
    createdDesignIds.push(newVersionId);

    const row = await prisma.design.findUniqueOrThrow({ where: { id: newVersionId } });
    expect(row.version).toBe(2);
    expect(row.parentVersionId).toBe(design.id);

    expect(result.worldCommands).toHaveLength(1);
    expect(result.worldCommands[0]).toMatchObject({ intent: "revise_design", target: newVersionId, operation: "update", scope: "design", version: 2, result: "ok" });
  });

  it("NEVER mutates an APPROVED design — the orchestrator's own guard, not just a UI-level check", async () => {
    const design = await createDesign(projectId, {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Approved orchestrator test" },
      components: [{ id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } }],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      behaviors: [],
      metadata: {},
    });
    createdDesignIds.push(design.id);
    await approveDesign(design.id);

    const result = await orchestrator.handle({ question: "Haz la sala más grande", projectId, month: 6, designId: design.id });
    expect(result.toolCalls).toEqual([]);
    expect(result.answer).toMatch(/aprobado/i);

    // No new version was created — the design's own version chain has exactly one row.
    const versions = await prisma.design.findMany({ where: { OR: [{ id: design.id }, { parentVersionId: design.id }] } });
    expect(versions).toHaveLength(1);

    // The blocked attempt is itself disclosed as a structured, failed WorldCommand — not silently dropped.
    expect(result.worldCommands).toHaveLength(1);
    expect(result.worldCommands[0]).toMatchObject({ intent: "revise_design", target: design.id, scope: "design", result: "error" });
  });

  it("falls through to the twin copilot for a question unrelated to any design command", async () => {
    const result = await orchestrator.handle({ question: "What is the current project progress?", projectId, month: 6 });
    expect(result.toolCalls.find((t) => t.tool === "create_design" || t.tool === "revise_design")).toBeUndefined();
    expect(result.answer).toMatch(/%/); // real progress answer includes a percentage, same as copilot.test.ts's own assertion
    expect(result.source).toBe("deterministic");
    expect(result.worldCommands).toEqual([]); // a pure question triggers no scene action, so no world command either
  });

  it("Fase 31 — a scene-control sentence produces a scope:'scene' WorldCommand per SceneAction, not just a raw ToolCall", async () => {
    const result = await orchestrator.handle({ question: "llévame a la piscina", projectId, month: 6 });
    expect(result.sceneActions.length).toBeGreaterThan(0);
    expect(result.worldCommands.length).toBe(result.sceneActions.length);
    for (const cmd of result.worldCommands) {
      expect(cmd.scope).toBe("scene");
      expect(cmd.operation).toBe("update");
      expect(cmd.result).toBe("ok");
      expect(cmd.intent.startsWith("scene.")).toBe(true);
    }
  });

  it("never lets the orchestrator itself touch Prisma directly — it only ever calls existing, already-tested domain functions", () => {
    // Structural check: the module doesn't import PrismaClient/prisma directly for mutation — this is a documentation-as-test guard against a future regression that would let free text reach the database unvalidated.
    const source = DeterministicOrchestrator.toString();
    expect(source).not.toMatch(/prisma\.\w+\.(create|update|delete)\(/);
  });
});
