import { describe, it, expect } from "vitest";
import { diffWorldStates } from "./diff";
import type { WorldEntity, WorldState } from "./types";

function entity(id: string, overrides: Partial<WorldEntity> = {}): WorldEntity {
  return { id, type: "building", name: id, position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {}, ...overrides };
}

describe("diffWorldStates (Fase 32 — World Snapshot diff)", () => {
  it("reports an entity present only in 'after' as ADDED", () => {
    const before: WorldState = { entities: [] };
    const after: WorldState = { entities: [entity("a")] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toEqual([{ type: "ADDED", entityId: "a", entityName: "a", details: { entity: after.entities[0] } }]);
  });

  it("reports an entity present only in 'before' as REMOVED", () => {
    const before: WorldState = { entities: [entity("a")] };
    const after: WorldState = { entities: [] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toEqual([{ type: "REMOVED", entityId: "a", entityName: "a", details: { entity: before.entities[0] } }]);
  });

  it("reports a position change as MOVED with from/to", () => {
    const before: WorldState = { entities: [entity("a", { position: { x: 0, y: 0, z: 0 } })] };
    const after: WorldState = { entities: [entity("a", { position: { x: 0, y: 0, z: -10 } })] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toEqual([{ type: "MOVED", entityId: "a", entityName: "a", details: { from: { x: 0, y: 0, z: 0 }, to: { x: 0, y: 0, z: -10 } } }]);
  });

  it("reports a property change as PROPERTY_CHANGED, aggregating every changed key for that entity into one change", () => {
    const before: WorldState = { entities: [entity("a", { properties: { status: "active", capacity: 40 } })] };
    const after: WorldState = { entities: [entity("a", { properties: { status: "closed", capacity: 40 } })] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toEqual([{ type: "PROPERTY_CHANGED", entityId: "a", entityName: "a", details: { status: { from: "active", to: "closed" } } }]);
  });

  it("reports relation additions/removals as RELATIONSHIP_CHANGED", () => {
    const before: WorldState = { entities: [entity("a", { relations: [{ type: "connectedTo", targetId: "b" }] })] };
    const after: WorldState = { entities: [entity("a", { relations: [{ type: "connectedTo", targetId: "c" }] })] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toEqual([
      { type: "RELATIONSHIP_CHANGED", entityId: "a", entityName: "a", details: { added: [{ type: "connectedTo", targetId: "c" }], removed: [{ type: "connectedTo", targetId: "b" }] } },
    ]);
  });

  it("an entity with no real change produces zero diff entries — never a false positive", () => {
    const state: WorldState = { entities: [entity("a", { properties: { status: "active" }, relations: [{ type: "contains", targetId: "x" }] })] };
    expect(diffWorldStates(state, JSON.parse(JSON.stringify(state))).changes).toEqual([]);
  });

  it("a single entity can produce multiple change entries at once (moved AND re-flagged)", () => {
    const before: WorldState = { entities: [entity("a", { position: { x: 0, y: 0, z: 0 }, properties: { status: "active" } })] };
    const after: WorldState = { entities: [entity("a", { position: { x: 10, y: 0, z: 0 }, properties: { status: "relocated" } })] };
    const diff = diffWorldStates(before, after);
    expect(diff.changes.map((c) => c.type).sort()).toEqual(["MOVED", "PROPERTY_CHANGED"]);
  });

  it("real scenario shape: comparing a baseline campus to a v2 where Building B moved north matches the mission's own example", () => {
    const before: WorldState = {
      entities: [entity("building-a", { name: "Building A" }), entity("building-b", { name: "Building B", position: { x: 20, y: 0, z: 15 } })],
    };
    const after: WorldState = {
      entities: [entity("building-a", { name: "Building A" }), entity("building-b", { name: "Building B", position: { x: 20, y: 0, z: 5 } })],
    };
    const diff = diffWorldStates(before, after);
    expect(diff.changes).toHaveLength(1);
    expect(diff.changes[0]).toMatchObject({ type: "MOVED", entityId: "building-b", details: { from: { x: 20, y: 0, z: 15 }, to: { x: 20, y: 0, z: 5 } } });
  });
});
