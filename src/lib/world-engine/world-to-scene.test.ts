import { describe, it, expect } from "vitest";
import { worldStateToScene } from "./world-to-scene";
import { flattenSceneEntities } from "../scene-graph/types";
import type { WorldState } from "./types";

describe("worldStateToScene (mission section 18 — World -> Scene Graph -> Three.js, reusing the existing Scene shape)", () => {
  const state: WorldState = {
    entities: [
      { id: "building-a", type: "building", name: "Building A", position: { x: 0, y: 0, z: 0 }, dimensions: { width: 10, height: 5, depth: 10 }, properties: {}, relations: [{ type: "contains", targetId: "sensor-1" }], metadata: {} },
      { id: "sensor-1", type: "sensor", name: "Sensor 1", position: { x: 2, y: 3, z: 2 }, properties: { sensorType: "camera" }, relations: [], metadata: {} },
    ],
  };

  it("produces one SceneEntity per WorldEntity with the world's real position", () => {
    const scene = worldStateToScene(state, "Test World", "world");
    const flat = flattenSceneEntities(scene);
    expect(flat.map((e) => e.id).sort()).toEqual(["building-a", "sensor-1"]);
    const sensor = flat.find((e) => e.id === "sensor-1")!;
    expect(sensor.transform.position).toEqual([2, 3, 2]);
  });

  it("encodes WorldEntity.dimensions into transform.scale (the same unit-primitive convention geometry.ts/blender-generate.py already use), defaulting to a unit size when none is given", () => {
    const scene = worldStateToScene(state, "Test World", "world");
    const flat = flattenSceneEntities(scene);
    expect(flat.find((e) => e.id === "building-a")!.transform.scale).toEqual([10, 5, 10]);
    expect(flat.find((e) => e.id === "sensor-1")!.transform.scale).toEqual([1, 1, 1]);
  });

  it("carries WorldEntity.properties through to SceneEntity.properties — the seam a state-reactive renderer (e.g. the hydrogen plant's tank color) reads", () => {
    const scene = worldStateToScene(state, "Test World", "world");
    const sensor = flattenSceneEntities(scene).find((e) => e.id === "sensor-1")!;
    expect(sensor.properties).toEqual({ sensorType: "camera" });
  });

  it("carries World relations through unchanged, including relation types the construction-era Scene type never had", () => {
    const scene = worldStateToScene(state, "Test World", "world");
    const building = flattenSceneEntities(scene).find((e) => e.id === "building-a")!;
    expect(building.relations).toEqual([{ type: "contains", targetId: "sensor-1" }]);
  });

  it("always includes at least one light and one camera — a world is never rendered blind", () => {
    const scene = worldStateToScene(state, "Test World", "world");
    expect(scene.lights.length).toBeGreaterThan(0);
    expect(scene.cameras.length).toBeGreaterThan(0);
    expect(scene.cameras[0].fov).toBeGreaterThan(0);
  });

  it("handles an empty world without crashing (a brand-new world before anything is added)", () => {
    const scene = worldStateToScene({ entities: [] }, "Empty", "world");
    expect(scene.entities).toEqual([]);
    expect(scene.cameras).toHaveLength(1);
  });
});
