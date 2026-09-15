import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../prisma";
import { createWorld, getWorld, getLatestSnapshot, appendSnapshot, listSnapshots, getSnapshot } from "./persistence";
import { applyWorldCommand } from "./command";
import type { WorldState } from "./types";

describe("World persistence (real SQLite integration, Fase 32)", () => {
  const createdWorldIds: string[] = [];

  afterEach(async () => {
    while (createdWorldIds.length) {
      const id = createdWorldIds.pop()!;
      await prisma.worldScenario.deleteMany({ where: { worldId: id } });
      await prisma.worldSnapshot.deleteMany({ where: { worldId: id } });
      await prisma.world.delete({ where: { id } }).catch(() => {});
    }
  });

  const initialState: WorldState = {
    entities: [
      { id: "building-a", type: "building", name: "Building A", position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {} },
    ],
  };

  it("createWorld persists a real World row AND its version-1 snapshot together — never a world with zero snapshots", async () => {
    const { world, snapshot } = await createWorld("Test Campus", "world", initialState);
    createdWorldIds.push(world.id);

    expect(world.name).toBe("Test Campus");
    expect(snapshot.version).toBe(1);
    expect(snapshot.parentVersionId).toBeNull();
    expect(snapshot.state.entities).toHaveLength(1);

    const reloaded = await getWorld(world.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded!.id).toBe(world.id);
  });

  it("appendSnapshot creates a NEW row chained via parentVersionId — never mutates the previous snapshot", async () => {
    const { world, snapshot: v1 } = await createWorld("Chain Test", "world", initialState);
    createdWorldIds.push(world.id);

    const movedState = applyWorldCommand(v1.state, { intent: "modify_world", target: "building-a", operation: "translate", parameters: { z: -10 } });
    const v2 = await appendSnapshot(world.id, v1.id, movedState, "Moved Building A south");

    expect(v2.version).toBe(2);
    expect(v2.parentVersionId).toBe(v1.id);
    expect(v2.state.entities[0].position).toEqual({ x: 0, y: 0, z: -10 });

    // v1's own row is untouched — re-reading it gives the ORIGINAL position, not the moved one.
    const v1Reloaded = await getSnapshot(v1.id);
    expect(v1Reloaded!.state.entities[0].position).toEqual({ x: 0, y: 0, z: 0 });

    const latest = await getLatestSnapshot(world.id);
    expect(latest!.id).toBe(v2.id);

    const allVersions = await listSnapshots(world.id);
    expect(allVersions.map((s) => s.version)).toEqual([1, 2]);
  });

  it("getLatestSnapshot / getWorld return null for a nonexistent id instead of throwing", async () => {
    expect(await getWorld("nonexistent-world-id")).toBeNull();
    expect(await getLatestSnapshot("nonexistent-world-id")).toBeNull();
  });
});
