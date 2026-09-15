import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../prisma";
import { createWorld } from "./persistence";
import { handleWorldMessage } from "./world-orchestrator";
import type { WorldState } from "./types";

describe("handleWorldMessage (World Orchestrator, real SQLite integration)", () => {
  const createdWorldIds: string[] = [];

  afterEach(async () => {
    while (createdWorldIds.length) {
      const id = createdWorldIds.pop()!;
      await prisma.worldSnapshot.deleteMany({ where: { worldId: id } });
      await prisma.world.delete({ where: { id } }).catch(() => {});
    }
  });

  const initialState: WorldState = {
    entities: [{ id: "building-b", type: "building", name: "Edificio B", position: { x: 20, y: 0, z: 15 }, properties: {}, relations: [], metadata: {} }],
  };

  it("'¿qué elementos existen?' answers from the REAL current world state", async () => {
    const { world } = await createWorld("Orchestrator Test", "world", initialState);
    createdWorldIds.push(world.id);

    const result = await handleWorldMessage(world.id, "¿qué elementos existen en este mundo?");
    expect(result.source).toBe("deterministic");
    expect(result.answer).toContain("Edificio B");
    expect(result.answer).toContain("building-b");
  });

  it("'mueve el edificio B 10 metros más al norte' creates a REAL new snapshot version with the entity actually moved", async () => {
    const { world, snapshot: v1 } = await createWorld("Move Test", "world", initialState);
    createdWorldIds.push(world.id);

    const result = await handleWorldMessage(world.id, "crea una variante donde el edificio B esté 10 metros más al norte");
    expect(result.newSnapshot).toBeDefined();
    expect(result.newSnapshot!.version).toBe(2);
    expect(result.newSnapshot!.parentVersionId).toBe(v1.id);
    expect(result.newSnapshot!.state.entities[0].position).toEqual({ x: 20, y: 0, z: 5 });
  });

  it("unrecognized text gets an honest 'I don't recognize this' answer, never a fabricated action", async () => {
    const { world } = await createWorld("Unrecognized Test", "world", initialState);
    createdWorldIds.push(world.id);
    const result = await handleWorldMessage(world.id, "cuéntame un chiste");
    expect(result.answer).toMatch(/no reconocí/i);
  });

  it("run_scenario/compare_scenarios intents honestly defer to the UI panel instead of guessing which scenario", async () => {
    const { world } = await createWorld("Defer Test", "world", initialState);
    createdWorldIds.push(world.id);
    const run = await handleWorldMessage(world.id, "ejecuta el escenario");
    expect(run.answer).toMatch(/panel de escenarios/i);
    const compare = await handleWorldMessage(world.id, "compara los escenarios");
    expect(compare.answer).toMatch(/panel/i);
  });
});
