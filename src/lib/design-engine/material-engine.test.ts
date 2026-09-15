import { describe, it, expect } from "vitest";
import { assignSurfaceMaterial, resolveSurfaceMaterial, surfaceMaterialPath, resolveMaterialPreset, MATERIAL_KIND_PRESETS } from "./material-engine";
import type { DesignSpecification } from "./types";

const spec: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "Test" },
  components: [
    { id: "kitchen", type: "room", label: "Cocina", dimensions: { width: 3, length: 3, unit: "m" } },
    { id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } },
  ],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

describe("Material Engine (Fase 9)", () => {
  it("assigns a room.surface material and it can be read back", () => {
    const { spec: updated, path } = assignSurfaceMaterial(spec, "kitchen", "floor", "marble", { label: "Mármol", colorHex: "#e5e0d8" });
    expect(path).toBe("kitchen.floor");
    expect(resolveSurfaceMaterial(updated, "kitchen", "floor")).toEqual({ label: "Mármol", colorHex: "#e5e0d8" });
  });

  it("only touches the targeted room.surface — every other assignment stays independent", () => {
    let updated = assignSurfaceMaterial(spec, "kitchen", "floor", "marble", { label: "Mármol" }).spec;
    updated = assignSurfaceMaterial(updated, "living_room", "wall", "gray", { label: "Gris" }).spec;

    expect(resolveSurfaceMaterial(updated, "kitchen", "floor")?.label).toBe("Mármol");
    expect(resolveSurfaceMaterial(updated, "living_room", "wall")?.label).toBe("Gris");
    expect(resolveSurfaceMaterial(updated, "kitchen", "wall")).toBeNull();
    expect(resolveSurfaceMaterial(updated, "living_room", "floor")).toBeNull();
  });

  it("refuses to assign a material to a component that doesn't exist in the design", () => {
    expect(() => assignSurfaceMaterial(spec, "nonexistent_room", "floor", "x", { label: "X" })).toThrow(/no component/i);
  });

  it("refuses an unknown surface name instead of silently accepting it", () => {
    // @ts-expect-error deliberately invalid surface to prove the runtime guard, not just the type
    expect(() => assignSurfaceMaterial(spec, "kitchen", "ceiling", "x", { label: "X" })).toThrow(/unknown surface/i);
  });

  it("resolveSurfaceMaterial returns null (not undefined-triggered crash) when nothing was ever assigned", () => {
    expect(resolveSurfaceMaterial(spec, "kitchen", "floor")).toBeNull();
  });

  it("surfaceMaterialPath is the exact key format surfaceMaterials uses", () => {
    expect(surfaceMaterialPath("kitchen", "wall")).toBe("kitchen.wall");
  });
});

describe("resolveMaterialPreset (Fase 30 — Real Material Pipeline)", () => {
  it("defaults to the 'paint' preset when a MaterialRef predates the kind field", () => {
    expect(resolveMaterialPreset({ label: "Gris", colorHex: "#9ca3af" })).toEqual(MATERIAL_KIND_PRESETS.paint);
  });

  it("resolves glass to a physically distinct preset — near-zero roughness, real transmission/IOR", () => {
    const preset = resolveMaterialPreset({ label: "Vidrio", kind: "glass" });
    expect(preset.transmission).toBeGreaterThan(0.5);
    expect(preset.roughness).toBeLessThan(0.1);
  });

  it("resolves metal to metallic=1, unlike every non-metal kind", () => {
    expect(resolveMaterialPreset({ label: "Acero", kind: "metal" }).metallic).toBe(1);
    for (const kind of Object.keys(MATERIAL_KIND_PRESETS) as (keyof typeof MATERIAL_KIND_PRESETS)[]) {
      if (kind !== "metal") expect(MATERIAL_KIND_PRESETS[kind].metallic).toBe(0);
    }
  });
});
