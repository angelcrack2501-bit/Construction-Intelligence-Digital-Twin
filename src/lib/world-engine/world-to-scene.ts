/**
 * World -> Scene Graph (mission section 18 — "Utilizar el renderer
 * existente. NO crear otro renderer."). Reuses the exact same semantic
 * `Scene`/`SceneEntity`/`SceneLight`/`SceneCamera` types
 * design-engine/geometry.ts + scene-graph/builder.ts already produce for
 * Design Studio — WorldStudioViewer.tsx (the one new renderer this mission
 * adds) walks a generic `Scene`, the same shape either pipeline produces,
 * so it is genuinely one renderer serving two domain sources, not two
 * renderers.
 *
 * Deliberately a PURE, cheap function (no Blender, no filesystem, no
 * network) — it is called every simulation step during playback to turn
 * that step's WorldState into a fresh Scene for React to re-render, so it
 * must be fast enough to run at animation-frame rates. A photoreal Blender
 * export of a WorldSnapshot is legitimate FUTURE work (the same
 * `GeometryProvider` seam design-engine/blender-adapter.ts already defines
 * could accept a World-shaped input too) but is explicitly out of scope for
 * the live, playable simulation view this mission's Golden Demo needs.
 */
import type { WorldEntity, WorldState } from "./types";
import type { Scene, SceneCamera, SceneEntity, SceneLight, SceneRelation } from "../scene-graph/types";

const DEFAULT_ENTITY_SIZE: [number, number, number] = [1, 1, 1];

function convertEntity(entity: WorldEntity): SceneEntity {
  const relations: SceneRelation[] = entity.relations.map((r) => ({ type: r.type, targetId: r.targetId }));
  // Same convention design-engine/geometry.ts + blender-generate.py already
  // use for a box primitive: a unit cube's `scale` IS its real size in
  // meters, so a renderer never needs a separate "dimensions" field on
  // SceneEntity just to know how big to draw something.
  // design-bridge.ts's Design -> World connective tissue: an entity created
  // from an approved, Blender-generated design carries its real GLB path in
  // metadata.assetRef. SceneEntity has always had this field (design-engine/
  // scene-graph has used it since Fase 12) — this is the first PRODUCER of
  // it from the World side, not a new capability of the render layer. A
  // real asset already has its own authored scale baked into the file — a
  // dimensions-derived unit-cube scale would double-apply on top of it, so
  // asset-backed entities keep an untouched [1,1,1] scale.
  const assetRef = typeof entity.metadata.assetRef === "string" ? entity.metadata.assetRef : undefined;
  const scale: [number, number, number] = assetRef ? [1, 1, 1] : entity.dimensions ? [entity.dimensions.width, entity.dimensions.height, entity.dimensions.depth] : DEFAULT_ENTITY_SIZE;
  return {
    id: entity.id,
    type: entity.type,
    label: entity.name,
    transform: { position: [entity.position.x, entity.position.y, entity.position.z], rotation: [0, 0, 0], scale },
    assetRef,
    properties: entity.properties,
    relations,
    children: [], // WorldEntity is a flat list — nesting is expressed via "contains" relations (relationsFrom/relationsTo), not literal tree structure, since a world's containment can change at runtime (an agent can walk into a different zone) unlike a design's fixed component tree
  };
}

function defaultLights(): SceneLight[] {
  return [
    { id: "light.ambient", kind: "ambient", color: "#ffffff", intensity: 0.7 },
    { id: "light.sun", kind: "directional", color: "#fff1e0", intensity: 0.9, position: [30, 40, 20] },
  ];
}

function defaultCamera(state: WorldState): SceneCamera {
  const xs = state.entities.map((e) => e.position.x);
  const zs = state.entities.map((e) => e.position.z);
  const spanX = xs.length > 0 ? Math.max(...xs) - Math.min(...xs) : 20;
  const spanZ = zs.length > 0 ? Math.max(...zs) - Math.min(...zs) : 20;
  const distance = Math.max(spanX, spanZ, 20) * 0.9;
  const centerX = xs.length > 0 ? (Math.max(...xs) + Math.min(...xs)) / 2 : 0;
  const centerZ = zs.length > 0 ? (Math.max(...zs) + Math.min(...zs)) / 2 : 0;
  return { id: "camera.default", position: [centerX + distance, distance * 0.8, centerZ + distance], lookAt: [centerX, 0, centerZ], fov: 50 };
}

export function worldStateToScene(state: WorldState, name: string, domain: string): Scene {
  return {
    id: `scene.${name.toLowerCase().replace(/\s+/g, "_")}`,
    name,
    domain,
    entities: state.entities.map(convertEntity),
    lights: defaultLights(),
    cameras: [defaultCamera(state)],
  };
}
