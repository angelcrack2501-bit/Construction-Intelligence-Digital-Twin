import { describe, it, expect } from "vitest";
import { buildSceneFromGeometry } from "./builder";
import { flattenSceneEntities, findEntity } from "./types";
import { designToGeometry } from "../design-engine/geometry";
import type { DesignSpecification } from "../design-engine/types";

const apartmentSpec: DesignSpecification = {
  domain: "architecture",
  type: "Apartment",
  identity: { name: "Apartamento Escena" },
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

describe("buildSceneFromGeometry (Fase 12)", () => {
  it("produces a Scene with real entities carrying the SAME ids the geometry tree used — identity is preserved end to end", () => {
    const geometry = designToGeometry(apartmentSpec);
    const scene = buildSceneFromGeometry(geometry, apartmentSpec);

    const flat = flattenSceneEntities(scene);
    expect(flat.some((e) => e.id === "living_room")).toBe(true);
    expect(flat.some((e) => e.id === "living_room.floor")).toBe(true);
    expect(flat.some((e) => e.id === "living_room.wall.north")).toBe(true);
  });

  it("gives every scene at least one light and one camera — a scene must be renderable, never silently empty", () => {
    const scene = buildSceneFromGeometry(designToGeometry(apartmentSpec), apartmentSpec);
    expect(scene.lights.length).toBeGreaterThan(0);
    expect(scene.cameras.length).toBeGreaterThan(0);
  });

  it("adds real, queryable relations: a room 'contains' its floor and walls, and each of those has a 'parent'/'locatedIn' relation back", () => {
    const scene = buildSceneFromGeometry(designToGeometry(apartmentSpec), apartmentSpec);
    const livingRoom = findEntity(scene, "living_room")!;
    const floor = findEntity(scene, "living_room.floor")!;

    expect(livingRoom.relations).toContainEqual({ type: "contains", targetId: "living_room.floor" });
    expect(floor.relations).toContainEqual({ type: "parent", targetId: "living_room" });
    expect(floor.relations).toContainEqual({ type: "locatedIn", targetId: "living_room" });
  });

  it("carries the design's style keywords into the scene's environment", () => {
    const withStyle: DesignSpecification = { ...apartmentSpec, style: { keywords: ["industrial", "moderno"] } };
    const scene = buildSceneFromGeometry(designToGeometry(withStyle), withStyle);
    expect(scene.environment?.keywords).toEqual(["industrial", "moderno"]);
  });

  it("carries a component's materialRef through to its scene entity", () => {
    const withMaterial: DesignSpecification = { ...apartmentSpec, components: [{ ...apartmentSpec.components[0], materialRef: "wood" }, apartmentSpec.components[1]] };
    const geometry = designToGeometry(withMaterial);
    const scene = buildSceneFromGeometry(geometry, withMaterial);
    const floor = findEntity(scene, "living_room.floor")!;
    expect(floor.materialRef).toBe("wood");
  });

  it("is pure and JSON-serializable — no React/Three/Blender types leak into the tree", () => {
    const scene = buildSceneFromGeometry(designToGeometry(apartmentSpec), apartmentSpec);
    expect(() => JSON.stringify(scene)).not.toThrow();
    expect(JSON.parse(JSON.stringify(scene))).toEqual(scene);
  });

  it("findEntity returns null for an id that doesn't exist, never throws or guesses", () => {
    const scene = buildSceneFromGeometry(designToGeometry(apartmentSpec), apartmentSpec);
    expect(findEntity(scene, "nonexistent")).toBeNull();
  });
});
