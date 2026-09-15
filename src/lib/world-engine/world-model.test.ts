import { describe, it, expect } from "vitest";
import { addEntity, removeEntity, moveEntity, translateEntity, resizeEntity, setEntityProperty, addRelation, removeRelation } from "./world-model";
import type { WorldEntity, WorldState } from "./types";

function entity(id: string, overrides: Partial<WorldEntity> = {}): WorldEntity {
  return { id, type: "building", name: id, position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {}, ...overrides };
}

describe("world-model (pure WorldState transitions)", () => {
  it("addEntity never mutates the input state (returns a new object)", () => {
    const state: WorldState = { entities: [] };
    const next = addEntity(state, entity("a"));
    expect(state.entities).toHaveLength(0); // original untouched
    expect(next.entities).toHaveLength(1);
  });

  it("addEntity refuses a duplicate id instead of silently overwriting it", () => {
    const state = addEntity({ entities: [] }, entity("a"));
    expect(() => addEntity(state, entity("a"))).toThrow(/already exists/i);
  });

  it("removeEntity strips relations elsewhere in the world that pointed at the removed entity", () => {
    let state: WorldState = { entities: [] };
    state = addEntity(state, entity("a"));
    state = addEntity(state, entity("b"));
    state = addRelation(state, "a", { type: "contains", targetId: "b" });
    state = removeEntity(state, "b");
    expect(state.entities.map((e) => e.id)).toEqual(["a"]);
    expect(state.entities[0].relations).toEqual([]); // the dangling "contains -> b" relation is gone, not orphaned
  });

  it("removeEntity throws for a nonexistent id — never a silent no-op", () => {
    expect(() => removeEntity({ entities: [] }, "ghost")).toThrow(/no entity/i);
  });

  it("moveEntity sets an absolute position; translateEntity adds a delta to the current one", () => {
    let state = addEntity({ entities: [] }, entity("a", { position: { x: 5, y: 0, z: 5 } }));
    state = translateEntity(state, "a", { z: -10 });
    expect(state.entities[0].position).toEqual({ x: 5, y: 0, z: -5 });

    state = moveEntity(state, "a", { x: 100, y: 0, z: 100 });
    expect(state.entities[0].position).toEqual({ x: 100, y: 0, z: 100 });
  });

  it("resizeEntity and setEntityProperty only touch the targeted entity", () => {
    let state = addEntity({ entities: [] }, entity("a"));
    state = addEntity(state, entity("b"));
    state = resizeEntity(state, "a", { width: 10, height: 5, depth: 10 });
    state = setEntityProperty(state, "a", "status", "active");

    expect(state.entities.find((e) => e.id === "a")?.dimensions).toEqual({ width: 10, height: 5, depth: 10 });
    expect(state.entities.find((e) => e.id === "a")?.properties.status).toBe("active");
    expect(state.entities.find((e) => e.id === "b")?.dimensions).toBeUndefined();
    expect(state.entities.find((e) => e.id === "b")?.properties.status).toBeUndefined();
  });

  it("addRelation is idempotent — declaring the same relation twice is a no-op, not a duplicate", () => {
    let state = addEntity({ entities: [] }, entity("a"));
    state = addEntity(state, entity("b"));
    state = addRelation(state, "a", { type: "connectedTo", targetId: "b" });
    state = addRelation(state, "a", { type: "connectedTo", targetId: "b" });
    expect(state.entities.find((e) => e.id === "a")?.relations).toHaveLength(1);
  });

  it("addRelation refuses to point at a target that doesn't exist", () => {
    const state = addEntity({ entities: [] }, entity("a"));
    expect(() => addRelation(state, "a", { type: "connectedTo", targetId: "ghost" })).toThrow(/no entity/i);
  });

  it("removeRelation removes exactly the matching relation, leaving others intact", () => {
    let state = addEntity({ entities: [] }, entity("a"));
    state = addEntity(state, entity("b"));
    state = addEntity(state, entity("c"));
    state = addRelation(state, "a", { type: "connectedTo", targetId: "b" });
    state = addRelation(state, "a", { type: "connectedTo", targetId: "c" });
    state = removeRelation(state, "a", { type: "connectedTo", targetId: "b" });
    expect(state.entities.find((e) => e.id === "a")?.relations).toEqual([{ type: "connectedTo", targetId: "c" }]);
  });
});
