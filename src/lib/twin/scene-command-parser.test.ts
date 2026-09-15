import { describe, expect, it } from "vitest";
import { parseSceneCommand } from "./scene-command-parser";

describe("parseSceneCommand", () => {
  it("returns null for a plain data question — no scene keywords present", () => {
    expect(parseSceneCommand("What is the current project progress?")).toBeNull();
    expect(parseSceneCommand("¿Qué torre está retrasada?")).toBeNull();
  });

  it("recognizes a floor-finish command anchored to the target word, not just the material name", () => {
    const result = parseSceneCommand("Piso en madera oscura");
    expect(result).not.toBeNull();
    expect(result!.actions).toContainEqual({ kind: "floor", value: "Laminate Wood" });
  });

  it("does not confuse a wall-color word with a floor/cabinetry command absent the right anchor", () => {
    const result = parseSceneCommand("Quiero paredes blancas");
    expect(result!.actions).toContainEqual({ kind: "wall", value: "White" });
    expect(result!.actions.some((a) => a.kind === "floor")).toBe(false);
    expect(result!.actions.some((a) => a.kind === "cabinetry")).toBe(false);
  });

  it("recognizes multiple independent actions in one sentence", () => {
    const result = parseSceneCommand("Pon piso en madera oscura, luz de atardecer y llévame a la piscina");
    expect(result).not.toBeNull();
    expect(result!.actions).toContainEqual({ kind: "floor", value: "Laminate Wood" });
    expect(result!.actions).toContainEqual({ kind: "lighting", value: "Atardecer" });
    expect(result!.actions).toContainEqual({ kind: "view", value: "pool" });
    expect(result!.actions).toHaveLength(3);
  });

  it("defaults a mentioned MEP layer to enabled", () => {
    const result = parseSceneCommand("Muéstrame la capa eléctrica");
    expect(result!.actions).toContainEqual({ kind: "layer", layer: "electrical", enabled: true });
  });

  it("recognizes an explicit negation to disable a layer", () => {
    const result = parseSceneCommand("Oculta la capa eléctrica");
    expect(result!.actions).toContainEqual({ kind: "layer", layer: "electrical", enabled: false });
  });

  it("matches Spanish gender/number agreement, not just the dictionary-form adjective", () => {
    expect(parseSceneCommand("muros grises")!.actions).toContainEqual({ kind: "wall", value: "Concrete Gray" });
    expect(parseSceneCommand("gabinetes en melamina negra")!.actions).toContainEqual({ kind: "cabinetry", value: "Dark Melamine" });
    expect(parseSceneCommand("cocina blanca brillante")!.actions).toContainEqual({ kind: "cabinetry", value: "Glossy White" });
  });

  it("recognizes English phrasing too", () => {
    const result = parseSceneCommand("Take me to the facade view and turn on x-ray");
    expect(result!.actions).toContainEqual({ kind: "view", value: "facade" });
    expect(result!.actions).toContainEqual({ kind: "xray", enabled: true });
  });

  it("recognizes a room-selection command gated on both a select verb and a resolvable room reference", () => {
    expect(parseSceneCommand("muéstrame la habitación principal")!.actions).toContainEqual({ kind: "select-room", room: "BEDROOM" });
    expect(parseSceneCommand("resalta la cocina")!.actions).toContainEqual({ kind: "select-room", room: "KITCHEN" });
  });

  it("does not emit select-room for a material command that merely mentions a room name in passing", () => {
    // "cocina" appears here only as the cabinetry match's anchor word — no select verb precedes it, so this must stay a pure cabinetry command.
    const result = parseSceneCommand("cocina blanca brillante");
    expect(result!.actions.some((a) => a.kind === "select-room")).toBe(false);
  });
});
