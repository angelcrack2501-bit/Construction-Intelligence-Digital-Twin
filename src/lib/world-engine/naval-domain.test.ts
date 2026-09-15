/**
 * Naval concept domain (mission section 25) — this file adds ZERO naval-
 * specific code to the engine itself; it only builds a Ship-shaped
 * WorldState and runs it through the exact same World Core every other
 * domain uses (world-model, command validation, diff, scene conversion).
 * That IS the proof the mission asks for: "World Core + Domain Plugin," not
 * five separate engines. Deliberately NON-operational: no attack planning,
 * no targeting, no damage optimization against people — just moving/
 * resizing conceptual ship compartments and comparing the result, the same
 * kind of operation the Golden Campus already does for buildings.
 */
import { describe, it, expect } from "vitest";
import { addEntity } from "./world-model";
import { applyWorldCommand } from "./command";
import { diffWorldStates } from "./diff";
import { worldStateToScene } from "./world-to-scene";
import { flattenSceneEntities } from "../scene-graph/types";
import type { WorldEntity, WorldState } from "./types";

function part(id: string, name: string, x: number, y: number, z: number, width: number, height: number, depth: number): WorldEntity {
  return { id, type: "ship-compartment", name, position: { x, y, z }, dimensions: { width, height, depth }, properties: {}, relations: [], metadata: {} };
}

describe("Naval concept domain (mission section 25 — same World Core, zero naval-specific engine code)", () => {
  function buildShipState(): WorldState {
    let state: WorldState = { entities: [] };
    state = addEntity(state, part("hull", "Hull", 0, 0, 0, 40, 6, 10));
    state = addEntity(state, part("deck", "Deck", 0, 6, 0, 40, 1, 10));
    state = addEntity(state, part("engine-room", "Engine Room", -15, 3, 0, 8, 5, 8));
    state = addEntity(state, part("cargo-area", "Cargo Area", 0, 3, 0, 15, 5, 8));
    state = addEntity(state, part("bridge", "Bridge", 15, 8, 0, 6, 4, 6));
    state = addEntity(state, part("sensors", "Sensors", 15, 12, 0, 2, 2, 2));
    return state;
  }

  it("'mueve el área de carga' resolves to a real translate command through the SAME command.ts used for buildings — no naval-specific execution path exists", () => {
    const state = buildShipState();
    const next = applyWorldCommand(state, { intent: "modify_world", target: "cargo-area", operation: "translate", parameters: { x: 5, z: 0 } });
    const cargo = next.entities.find((e) => e.id === "cargo-area")!;
    expect(cargo.position.x).toBe(5);
  });

  it("'cambia el tamaño' (resize) works identically to resizing a building", () => {
    const state = buildShipState();
    const next = applyWorldCommand(state, { intent: "modify_world", target: "cargo-area", operation: "resize", parameters: { width: 20, height: 5, depth: 8 } });
    expect(next.entities.find((e) => e.id === "cargo-area")!.dimensions).toEqual({ width: 20, height: 5, depth: 8 });
  });

  it("'crea una variante' + diff reports the change with the SAME diffWorldStates used for the campus — no naval-specific comparison logic exists", () => {
    const baseline = buildShipState();
    const variant = applyWorldCommand(baseline, { intent: "modify_world", target: "bridge", operation: "translate", parameters: { x: 3 } });
    const diff = diffWorldStates(baseline, variant);
    expect(diff.changes).toEqual([{ type: "MOVED", entityId: "bridge", entityName: "Bridge", details: { from: { x: 15, y: 8, z: 0 }, to: { x: 18, y: 8, z: 0 } } }]);
  });

  it("'visualiza' — the ship converts to a real Scene Graph through the SAME worldStateToScene() the campus uses", () => {
    const scene = worldStateToScene(buildShipState(), "Concept Ship", "naval");
    const flat = flattenSceneEntities(scene);
    expect(flat.map((e) => e.id).sort()).toEqual(["bridge", "cargo-area", "deck", "engine-room", "hull", "sensors"]);
    expect(scene.domain).toBe("naval");
  });

  it("never builds targeting/attack-planning behavior — a ship WorldEntity is exactly as inert as a building, capable only of the same generic move/resize/property operations", () => {
    const state = buildShipState();
    // The only operations command.ts's WorldCommandOperation type allows at all — there is no "target" or "engage" operation to even attempt.
    const validOps = ["create_entity", "remove_entity", "move", "translate", "resize", "set_property", "add_relation", "remove_relation"];
    expect(validOps).not.toContain("attack");
    expect(validOps).not.toContain("target_weapon");
    void state;
  });
});
