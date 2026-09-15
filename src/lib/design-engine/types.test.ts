import { describe, it, expect } from "vitest";
import { parseDesignSpecification, findComponent, DesignSpecificationSchema } from "./types";

describe("DesignSpecification schema", () => {
  it("validates a real apartment-shaped specification", () => {
    const spec = parseDesignSpecification({
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Apartamento 3 habitaciones" },
      dimensions: { width: 8, length: 15, unit: "m" },
      components: [
        { id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" }, position: { x: 0, y: 0 } },
        { id: "bedroom_1", type: "room", label: "Habitación 1", dimensions: { width: 3, length: 3, unit: "m" }, position: { x: 4, y: 0 } },
      ],
      relationships: [{ subject: "living_room", relation: "adjacent_to", object: "bedroom_1" }],
      materials: { floor: { label: "Laminate Wood", colorHex: "#8a5a2b" } },
    });
    expect(spec.components).toHaveLength(2);
    expect(spec.materials.floor.label).toBe("Laminate Wood");
  });

  it("also validates a non-architecture domain — the schema is not hardcoded to apartments", () => {
    const spec = parseDesignSpecification({
      domain: "robotics",
      type: "Robot",
      identity: { name: "Explorer bot" },
      components: [
        { id: "head", type: "head", label: "Head", dimensions: { width: 0.3, length: 0.3, height: 0.3, unit: "m" } },
        { id: "torso", type: "torso", label: "Torso" },
      ],
    });
    expect(spec.domain).toBe("robotics");
    expect(spec.components.map((c) => c.type)).toEqual(["head", "torso"]);
  });

  it("rejects a specification missing required identity", () => {
    expect(() => parseDesignSpecification({ domain: "architecture", type: "Apartment", components: [] })).toThrow();
  });

  it("rejects a non-hex color reference", () => {
    const result = DesignSpecificationSchema.safeParse({
      domain: "architecture",
      type: "Apartment",
      identity: { name: "x" },
      materials: { wall: { label: "Bad", colorHex: "not-a-color" } },
    });
    expect(result.success).toBe(false);
  });

  it("finds a nested component by id at any depth", () => {
    const spec = parseDesignSpecification({
      domain: "architecture",
      type: "Apartment",
      identity: { name: "x" },
      components: [
        {
          id: "living_room",
          type: "room",
          label: "Sala",
          components: [{ id: "living_room_window_1", type: "window", label: "Ventana" }],
        },
      ],
    });
    expect(findComponent(spec, "living_room_window_1")?.type).toBe("window");
    expect(findComponent(spec, "nonexistent")).toBeNull();
  });
});
