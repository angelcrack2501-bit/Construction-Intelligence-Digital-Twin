import { describe, it, expect } from "vitest";
import { compareDesignSpecs } from "./comparison";
import type { DesignSpecification } from "./types";

const base: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "A" },
  dimensions: { width: 8, length: 12, unit: "m" },
  components: [
    { id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } },
    { id: "kitchen", type: "room", label: "Cocina", dimensions: { width: 3, length: 3, unit: "m" } },
  ],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

describe("compareDesignSpecs", () => {
  it("reports no changes when comparing a spec to itself", () => {
    const diff = compareDesignSpecs(base, base);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.changed).toEqual([]);
  });

  it("detects a resized component as 'changed', not added+removed", () => {
    const after: DesignSpecification = { ...base, components: [{ ...base.components[0], dimensions: { width: 6, length: 7, unit: "m" } }, base.components[1]] };
    const diff = compareDesignSpecs(base, after);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].componentId).toBe("living_room");
    expect(diff.changed[0].dimensionsBefore).toEqual({ width: 4, length: 5, unit: "m" });
    expect(diff.changed[0].dimensionsAfter).toEqual({ width: 6, length: 7, unit: "m" });
  });

  it("detects an added and a removed component correctly by id, not array position", () => {
    const after: DesignSpecification = { ...base, components: [base.components[0], { id: "bedroom_1", type: "room", label: "Habitación", dimensions: { width: 3, length: 3, unit: "m" } }] };
    const diff = compareDesignSpecs(base, after);
    expect(diff.added.map((c) => c.id)).toEqual(["bedroom_1"]);
    expect(diff.removed.map((c) => c.id)).toEqual(["kitchen"]);
  });

  it("never flags a reordered-but-unchanged component set as a diff", () => {
    const reordered: DesignSpecification = { ...base, components: [base.components[1], base.components[0]] };
    const diff = compareDesignSpecs(base, reordered);
    expect(diff.added).toEqual([]);
    expect(diff.removed).toEqual([]);
    expect(diff.changed).toEqual([]);
  });

  it("detects a material change even with identical dimensions", () => {
    const after: DesignSpecification = { ...base, components: [{ ...base.components[0], materialRef: "wood" }, base.components[1]] };
    const diff = compareDesignSpecs(base, after);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].materialRefAfter).toBe("wood");
  });

  it("reports total footprint area before/after when both specs declare dimensions", () => {
    const bigger: DesignSpecification = { ...base, dimensions: { width: 10, length: 15, unit: "m" } };
    const diff = compareDesignSpecs(base, bigger);
    expect(diff.totalAreaBefore).toBe(96);
    expect(diff.totalAreaAfter).toBe(150);
  });
});
