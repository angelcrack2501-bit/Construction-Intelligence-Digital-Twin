import { describe, it, expect } from "vitest";
import { parseWorldIntent } from "./nl-command-parser";
import type { WorldEntity, WorldState } from "./types";

function entity(id: string, name: string): WorldEntity {
  return { id, type: "building", name, position: { x: 20, y: 0, z: 15 }, properties: {}, relations: [], metadata: {} };
}

describe("parseWorldIntent (deterministic NL fallback, mission section 6)", () => {
  const state: WorldState = { entities: [entity("building-administration", "Edificio Administrativo"), entity("building-b", "Building B")] };

  it("the mission's own example: 'Mueve el edificio administrativo 10 metros hacia el norte' resolves to a real translate WorldCommand", () => {
    const intent = parseWorldIntent("Mueve el edificio administrativo 10 metros hacia el norte", state);
    expect(intent.kind).toBe("move_entity");
    if (intent.kind !== "move_entity") throw new Error("unreachable");
    expect(intent.command).toEqual({
      intent: "modify_world",
      target: "building-administration",
      operation: "translate",
      parameters: { x: 0, z: -10 },
    });
  });

  it("recognizes south/east/west and default distance when none is given", () => {
    expect(parseWorldIntent("mueve Building B al sur", state)).toMatchObject({ kind: "move_entity", command: { target: "building-b", parameters: { x: 0, z: 10 } } });
    expect(parseWorldIntent("mueve Building B 5 metros al este", state)).toMatchObject({ command: { parameters: { x: 5, z: 0 } } });
    expect(parseWorldIntent("mueve Building B 5 metros al oeste", state)).toMatchObject({ command: { parameters: { x: -5, z: 0 } } });
  });

  it("returns unrecognized (never guesses) when the entity name doesn't match anything in the world", () => {
    expect(parseWorldIntent("mueve el hangar 10 metros al norte", state).kind).toBe("unrecognized");
  });

  it("returns unrecognized when a move verb appears but no direction is given", () => {
    expect(parseWorldIntent("mueve Building B", state).kind).toBe("unrecognized");
  });

  it("recognizes 'crea un escenario donde llueva' with the rain environment", () => {
    const intent = parseWorldIntent("crea un escenario donde llueva", state);
    expect(intent).toMatchObject({ kind: "create_scenario", environment: { weather: "rain" } });
  });

  it("recognizes run/compare/explain/describe intents", () => {
    expect(parseWorldIntent("ejecuta el escenario", state).kind).toBe("run_scenario");
    expect(parseWorldIntent("compara los escenarios", state).kind).toBe("compare_scenarios");
    expect(parseWorldIntent("¿cuál fue la diferencia principal?", state).kind).toBe("explain_results");
    expect(parseWorldIntent("¿qué elementos existen en este mundo?", state).kind).toBe("describe_world");
  });

  it("plain unrelated text is unrecognized, not misfired into some other intent", () => {
    expect(parseWorldIntent("hola, ¿cómo estás?", state).kind).toBe("unrecognized");
  });
});
