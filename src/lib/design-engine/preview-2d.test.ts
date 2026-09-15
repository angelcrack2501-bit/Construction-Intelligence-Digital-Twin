import { describe, it, expect } from "vitest";
import { renderPreview2D, renderFloorPlan, renderComponentDiagram } from "./preview-2d";
import type { DesignSpecification } from "./types";

const apartmentSpec: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "Apartamento 3 habitaciones" },
  dimensions: { width: 8, length: 15, unit: "m" },
  components: [
    { id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } },
    { id: "kitchen", type: "room", label: "Cocina", dimensions: { width: 3, length: 3, unit: "m" } },
    { id: "bedroom_1", type: "room", label: "Habitación 1", dimensions: { width: 3, length: 3, unit: "m" } },
  ],
  relationships: [],
  materials: { floor: { label: "Wood", colorHex: "#8a5a2b" } },
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

const robotSpec: DesignSpecification = {
  domain: "robotics",
  type: "Robot",
  identity: { name: "Explorer bot" },
  components: [
    { id: "head", type: "head", label: "Head" },
    { id: "torso", type: "torso", label: "Torso" },
    { id: "arm_left", type: "arm", label: "Left arm" },
  ],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

describe("renderPreview2D", () => {
  it("produces valid, well-formed SVG for an apartment spec", () => {
    const svg = renderPreview2D(apartmentSpec);
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).toContain("Sala");
    expect(svg).toContain("Cocina");
  });

  it("is deterministic — same input, byte-identical output", () => {
    expect(renderPreview2D(apartmentSpec)).toBe(renderPreview2D(apartmentSpec));
  });

  it("chooses the floor plan renderer for a room-shaped spec (2+ dimensioned components)", () => {
    const svg = renderPreview2D(apartmentSpec);
    expect(svg).toBe(renderFloorPlan(apartmentSpec));
  });

  it("annotates each room with its own dimensions, not a shared placeholder", () => {
    const svg = renderFloorPlan(apartmentSpec);
    expect(svg).toContain("4×5m");
    expect(svg).toContain("3×3m");
  });

  it("draws the overall footprint outline when the spec declares one", () => {
    const svg = renderFloorPlan(apartmentSpec);
    expect(svg).toMatch(/stroke="#0f172a" stroke-width="3"/);
  });

  it("tags each rendered room with its component id, so a click handler could resolve it back to the spec", () => {
    const svg = renderFloorPlan(apartmentSpec);
    expect(svg).toContain('data-component-id="living_room"');
    expect(svg).toContain('data-component-id="kitchen"');
  });

  it("falls back to a generic component diagram for a non-architectural spec", () => {
    const svg = renderPreview2D(robotSpec);
    expect(svg).toBe(renderComponentDiagram(robotSpec));
    expect(svg).toContain("Head");
    expect(svg).toContain("Torso");
    expect(svg).not.toContain("stroke-width=\"3\""); // no floor-plan footprint outline
  });

  it("applies a component's material color when referenced", () => {
    const spec: DesignSpecification = {
      ...apartmentSpec,
      components: [{ ...apartmentSpec.components[0], materialRef: "floor" }],
    };
    expect(renderFloorPlan(spec)).toContain("#8a5a2b");
  });

  it("auto-lays-out components with no explicit position instead of overlapping them at the origin", () => {
    const svg = renderFloorPlan(apartmentSpec);
    const xs = [...svg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="\d[\d.]*" height="\d[\d.]*" fill="#e2e8f0"/g)].map((m) => m[1]);
    expect(new Set(xs).size).toBeGreaterThan(1);
  });
});
