/**
 * Scene Graph — Fase 12. The semantic model of "a world," independent of
 * React, Three.js, R3F, or Blender — no import from any of those appears
 * anywhere in this directory. A renderer adapter (the existing R3F twin, a
 * future Blender exporter, anything else) walks a `Scene` and creates its
 * own native objects from it; this file only describes WHAT exists and how
 * the pieces relate, never HOW to draw them.
 *
 * This is deliberately the semantic layer ABOVE GeometrySpecification
 * (Fase 8): geometry says "a box at this position"; a SceneEntity says "the
 * kitchen, which contains that box, which is located in the apartment" —
 * the relations a future AI Orchestrator (Fase 14) or multimodal copilot
 * would actually reason about ("move the camera to look at the kitchen"),
 * not something a raw geometry tree can express on its own.
 */
export type RelationType =
  | "contains"
  | "parent"
  | "attachedTo"
  | "references"
  | "dependsOn"
  | "locatedIn"
  // Additive (Fase 32 — AI World Engine): the World Model's own relation
  // vocabulary (world-engine/types.ts's WorldRelationType) carries straight
  // through world-to-scene.ts's conversion rather than being lossily mapped
  // onto the construction-era names above.
  | "connectedTo"
  | "adjacentTo"
  | "occupies"
  | "observes"
  | "blocks"
  | "routesTo";

export interface SceneRelation {
  type: RelationType;
  targetId: string;
}

export interface SceneTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface SceneEntity {
  /** Stable identity — for a construction-domain entity this is typically the DesignComponent/geometry node id; for a real Blender asset it's the objectId from scene-object.ts (Fase 7's identity contract), carried through unchanged rather than re-minted. */
  id: string;
  type: string;
  label: string;
  transform: SceneTransform;
  materialRef?: string;
  /** Points at a real registered Asset Engine version (Fase 6) or a Blender objectId when this entity is backed by an actual asset rather than pure procedural geometry — the seam a renderer uses to decide "load this file" vs. "draw this primitive." */
  assetRef?: string;
  /**
   * Additive (AXON hydrogen-plant domain): the originating WorldEntity's
   * property bag, when one exists — e.g. a tank's real `pressure_bar` or a
   * valve's `is_open`. A renderer that wants state-reactive visuals (color
   * that changes with pressure, an open/closed valve) reads this instead of
   * re-deriving state from nothing; a renderer that doesn't care (most of
   * them) simply never looks at it. Optional and untyped-value on purpose —
   * the render layer must not need to know a domain's property schema to
   * stay domain-agnostic.
   */
  properties?: Record<string, string | number | boolean>;
  relations: SceneRelation[];
  children: SceneEntity[];
}

export interface SceneLight {
  id: string;
  kind: "ambient" | "directional" | "point";
  color: string;
  intensity: number;
  position?: [number, number, number];
}

export interface SceneCamera {
  id: string;
  position: [number, number, number];
  lookAt: [number, number, number];
  fov: number;
}

export interface Scene {
  id: string;
  name: string;
  domain: string;
  entities: SceneEntity[];
  lights: SceneLight[];
  cameras: SceneCamera[];
  environment?: { background?: string; keywords?: string[] };
}

/** The top-level container (Fase 12's "World -> Scene -> ..."). A World holding more than one Scene is future work (e.g. multiple approved designs coexisting) — not fabricated here since nothing in this engine produces more than one Scene per World yet. */
export interface World {
  id: string;
  scenes: Scene[];
}

/** Depth-first walk of every entity in a scene (top-level and nested), for a renderer or a test that wants "every entity" without re-implementing the tree walk. */
export function flattenSceneEntities(scene: Scene): SceneEntity[] {
  const result: SceneEntity[] = [];
  function walk(entities: SceneEntity[]) {
    for (const e of entities) {
      result.push(e);
      walk(e.children);
    }
  }
  walk(scene.entities);
  return result;
}

export function findEntity(scene: Scene, id: string): SceneEntity | null {
  return flattenSceneEntities(scene).find((e) => e.id === id) ?? null;
}
