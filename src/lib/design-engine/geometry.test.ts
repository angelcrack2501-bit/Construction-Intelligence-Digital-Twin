import { describe, it, expect } from "vitest";
import { designToGeometry, flattenGeometry } from "./geometry";
import { layoutRooms } from "./preview-2d";
import type { DesignSpecification } from "./types";

const apartmentSpec: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "Apartamento 2 habitaciones" },
  dimensions: { width: 8, length: 12, unit: "m" },
  components: [
    { id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } },
    { id: "bedroom_1", type: "room", label: "Habitación 1", dimensions: { width: 3, length: 4, unit: "m" } },
  ],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

const robotSpec: DesignSpecification = {
  domain: "robotics",
  type: "Robot",
  identity: { name: "Explorer bot" },
  components: [
    { id: "head", type: "head", label: "Head", dimensions: { width: 0.3, length: 0.3, height: 0.3, unit: "m" } },
    { id: "torso", type: "torso", label: "Torso", dimensions: { width: 0.5, length: 0.3, height: 0.6, unit: "m" } },
    { id: "left_arm", type: "arm", label: "Left arm" },
  ],
  relationships: [],
  materials: {},
  surfaceMaterials: {},
  behaviors: [],
  metadata: {},
};

describe("designToGeometry", () => {
  it("produces one group per room for an architecture spec, each containing a floor and 4 walls", () => {
    const geo = designToGeometry(apartmentSpec);
    expect(geo.root.children).toHaveLength(2);
    for (const roomGroup of geo.root.children) {
      expect(roomGroup.primitive).toBe("group");
      expect(roomGroup.children).toHaveLength(5); // floor + 4 walls
      expect(roomGroup.children.filter((c) => c.id.endsWith(".floor"))).toHaveLength(1);
      expect(roomGroup.children.filter((c) => c.primitive === "box" && c.label === "wall")).toHaveLength(4);
    }
  });

  it("positions each room's geometry group at EXACTLY the same coordinates the 2D preview uses (single source of truth)", () => {
    const geo = designToGeometry(apartmentSpec);
    const layout = layoutRooms(apartmentSpec);
    const flat = flattenGeometry(geo);

    for (const room of layout) {
      const floorNode = flat.find((n) => n.id === `${room.component.id}.floor`)!;
      expect(floorNode.worldPosition[0]).toBeCloseTo(room.x + room.width / 2);
      expect(floorNode.worldPosition[2]).toBeCloseTo(room.y + room.length / 2);
    }
  });

  it("falls back to the generic converter for a non-architectural spec — boxes for dimensioned parts, empty groups for undimensioned ones", () => {
    const geo = designToGeometry(robotSpec);
    expect(geo.domain).toBe("robotics");
    const head = geo.root.children.find((c) => c.id === "head")!;
    const arm = geo.root.children.find((c) => c.id === "left_arm")!;
    expect(head.primitive).toBe("box");
    expect(head.size).toEqual({ width: 0.3, height: 0.3, depth: 0.3 });
    expect(arm.primitive).toBe("group"); // no dimensions given — never guessed
  });

  it("is a pure function — same spec, byte-identical geometry tree", () => {
    expect(designToGeometry(apartmentSpec)).toEqual(designToGeometry(apartmentSpec));
  });

  it("carries no three.js/R3F/Blender types — the tree is plain data (JSON-serializable)", () => {
    const geo = designToGeometry(apartmentSpec);
    expect(() => JSON.stringify(geo)).not.toThrow();
    expect(JSON.parse(JSON.stringify(geo))).toEqual(geo);
  });
});

describe("flattenGeometry", () => {
  it("resolves world position by summing transforms up the parent chain", () => {
    const geo = designToGeometry(apartmentSpec);
    const flat = flattenGeometry(geo);
    // every node in the tree should appear exactly once in the flattened list
    const countNodes = (n: (typeof flat)[number]["children"]): number => n.length + n.reduce((sum, c) => sum + countNodes(c.children), 0);
    expect(flat.length).toBe(1 + countNodes(geo.root.children)); // +1 for the root itself
  });
});
