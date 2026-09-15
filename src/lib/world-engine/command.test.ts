import { describe, it, expect } from "vitest";
import { validateWorldCommand, applyWorldCommand, applyWorldCommands, type WorldCommand } from "./command";
import { addEntity } from "./world-model";
import type { WorldEntity, WorldState } from "./types";

function entity(id: string, overrides: Partial<WorldEntity> = {}): WorldEntity {
  return { id, type: "building", name: id, position: { x: 0, y: 0, z: 0 }, properties: {}, relations: [], metadata: {}, ...overrides };
}

describe("validateWorldCommand (mission section 29 — schema + domain validation)", () => {
  const state: WorldState = { entities: [entity("building-a")] };

  it("accepts a well-formed move command against an existing target", () => {
    const result = validateWorldCommand({ intent: "modify_world", target: "building-a", operation: "move", parameters: { x: 0, z: -10 } }, state);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it("rejects a move against a target that doesn't exist — never silently no-ops", () => {
    const result = validateWorldCommand({ intent: "modify_world", target: "ghost", operation: "move", parameters: { x: 0 } }, state);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.field === "target")).toBe(true);
  });

  it("rejects move with no x/y/z at all", () => {
    const result = validateWorldCommand({ intent: "modify_world", target: "building-a", operation: "move", parameters: {} }, state);
    expect(result.valid).toBe(false);
  });

  it("rejects move with a non-numeric coordinate", () => {
    const result = validateWorldCommand({ intent: "modify_world", target: "building-a", operation: "move", parameters: { x: "ten" } }, state);
    expect(result.valid).toBe(false);
    expect(result.errors[0].field).toBe("parameters.x");
  });

  it("rejects create_entity when target doesn't match parameters.entity.id", () => {
    const result = validateWorldCommand(
      { intent: "create", target: "wrong-id", operation: "create_entity", parameters: { entity: entity("real-id") } },
      state
    );
    expect(result.valid).toBe(false);
  });

  it("rejects create_entity for an id that already exists", () => {
    const result = validateWorldCommand(
      { intent: "create", target: "building-a", operation: "create_entity", parameters: { entity: entity("building-a") } },
      state
    );
    expect(result.valid).toBe(false);
  });

  it("rejects add_relation pointing at a target that doesn't exist", () => {
    const result = validateWorldCommand(
      { intent: "relate", target: "building-a", operation: "add_relation", parameters: { type: "connectedTo", targetId: "ghost" } },
      state
    );
    expect(result.valid).toBe(false);
  });

  it("rejects set_property with a non-primitive value", () => {
    const result = validateWorldCommand(
      { intent: "set", target: "building-a", operation: "set_property", parameters: { key: "status", value: { nested: true } } },
      state
    );
    expect(result.valid).toBe(false);
  });
});

describe("applyWorldCommand (execution)", () => {
  it("the mission's own example — moving the administration building 10 meters north — actually changes position", () => {
    const state = addEntity({ entities: [] }, entity("building-administration", { position: { x: 20, y: 0, z: 15 } }));
    const command: WorldCommand = { intent: "modify_world", target: "building-administration", operation: "translate", parameters: { x: 0, z: -10 } };
    const next = applyWorldCommand(state, command);
    expect(next.entities[0].position).toEqual({ x: 20, y: 0, z: 5 });
  });

  it("throws (never silently corrupts state) when applying an invalid command directly", () => {
    const state: WorldState = { entities: [] };
    expect(() => applyWorldCommand(state, { intent: "x", target: "ghost", operation: "move", parameters: { x: 1 } })).toThrow();
  });

  it("create_entity then remove_entity round-trips back to the original state", () => {
    const state: WorldState = { entities: [] };
    const withEntity = applyWorldCommand(state, { intent: "create", target: "a", operation: "create_entity", parameters: { entity: entity("a") } });
    expect(withEntity.entities).toHaveLength(1);
    const removed = applyWorldCommand(withEntity, { intent: "remove", target: "a", operation: "remove_entity", parameters: {} });
    expect(removed.entities).toHaveLength(0);
  });

  it("applyWorldCommands threads state through a sequence in order — the exact mechanism scenario worldChanges replay on top of a baseline", () => {
    let state: WorldState = { entities: [entity("building-b", { position: { x: 20, y: 0, z: 15 } })] };
    state = applyWorldCommands(state, [
      { intent: "modify_world", target: "building-b", operation: "translate", parameters: { z: -10 } },
      { intent: "modify_world", target: "building-b", operation: "set_property", parameters: { key: "status", value: "relocated" } },
    ]);
    expect(state.entities[0].position).toEqual({ x: 20, y: 0, z: 5 });
    expect(state.entities[0].properties.status).toBe("relocated");
  });
});
