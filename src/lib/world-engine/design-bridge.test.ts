import { describe, it, expect } from "vitest";
import { designToWorldEntity } from "./design-bridge";
import { worldStateToScene } from "./world-to-scene";
import { flattenSceneEntities } from "../scene-graph/types";
import type { DesignRecord } from "../design-engine/versioning";
import type { AssetVersionRecord } from "../asset-engine/types";

function fakeDesign(overrides: Partial<DesignRecord> = {}): DesignRecord {
  return {
    id: "design-1",
    projectId: "project-1",
    parentVersionId: null,
    version: 2,
    status: "APPROVED",
    domain: "architecture",
    type: "Apartment",
    name: "Apartamento 3 habitaciones",
    spec: {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Apartamento 3 habitaciones" },
      dimensions: { width: 8, length: 15, unit: "m" },
      components: [],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      behaviors: [],
      metadata: {},
    },
    changeSummary: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function fakeAsset(overrides: Partial<AssetVersionRecord> = {}): AssetVersionRecord {
  return {
    id: "asset-version-1",
    assetId: "asset-1",
    assetKey: "design-design-1",
    version: 1,
    source: "blender-export",
    format: "glb",
    filePath: "/generated/designs/design-1.glb",
    checksum: "abc123",
    objectCount: 12,
    metadata: { generator: "blender-5.2" },
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("designToWorldEntity (Design -> World bridge)", () => {
  it("builds a real WorldEntity from an approved design + its registered Blender asset, carrying assetRef/designId in metadata", () => {
    const entity = designToWorldEntity(fakeDesign(), fakeAsset(), { x: 10, y: 0, z: 5 });
    expect(entity.id).toBe("design-design-1");
    expect(entity.type).toBe("apartment");
    expect(entity.name).toBe("Apartamento 3 habitaciones");
    expect(entity.position).toEqual({ x: 10, y: 0, z: 5 });
    expect(entity.dimensions).toEqual({ width: 8, height: 3, depth: 15 });
    expect(entity.metadata.assetRef).toBe("/generated/designs/design-1.glb");
    expect(entity.metadata.designId).toBe("design-1");
    expect(entity.properties.designVersion).toBe(2);
  });

  it("defaults position to the origin when none is given", () => {
    const entity = designToWorldEntity(fakeDesign(), fakeAsset());
    expect(entity.position).toEqual({ x: 0, y: 0, z: 0 });
  });

  it("handles a design with no dimensions (e.g. a creative/robot spec) without crashing — dimensions stays undefined, not a fabricated size", () => {
    const design = fakeDesign({ spec: { ...fakeDesign().spec, dimensions: undefined } });
    const entity = designToWorldEntity(design, fakeAsset());
    expect(entity.dimensions).toBeUndefined();
  });

  it("worldStateToScene reads metadata.assetRef back out as SceneEntity.assetRef — the real render-time payoff of the bridge", () => {
    const entity = designToWorldEntity(fakeDesign(), fakeAsset());
    const scene = worldStateToScene({ entities: [entity] }, "Test World", "world");
    const sceneEntity = flattenSceneEntities(scene).find((e) => e.id === entity.id)!;
    expect(sceneEntity.assetRef).toBe("/generated/designs/design-1.glb");
    // A real, authored GLB keeps its own baked-in scale — never double-scaled by WorldEntity.dimensions.
    expect(sceneEntity.transform.scale).toEqual([1, 1, 1]);
  });

  it("an entity with no assetRef still gets the dimensions-derived scale (unaffected regression check)", () => {
    const scene = worldStateToScene(
      { entities: [{ id: "plain", type: "building", name: "Plain", position: { x: 0, y: 0, z: 0 }, dimensions: { width: 4, height: 3, depth: 5 }, properties: {}, relations: [], metadata: {} }] },
      "Test World",
      "world"
    );
    expect(flattenSceneEntities(scene)[0].transform.scale).toEqual([4, 3, 5]);
    expect(flattenSceneEntities(scene)[0].assetRef).toBeUndefined();
  });
});
