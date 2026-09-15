/**
 * Design -> World bridge (MASTER TURBO section 5/11) — closes the gap
 * between the two systems this repo already has fully working in
 * isolation: Design Studio's real Design->Geometry->Blender->GLB pipeline,
 * and the World Engine's World->Scenario->Simulation->Comparison pipeline.
 * Before this file, an approved, Blender-generated design had no way to
 * become part of a simulable World — this is that connective tissue, not a
 * new engine: it only reads an already-real Design + AssetVersion and
 * produces one plain WorldEntity, using fields WorldEntity already has.
 *
 * WorldEntity itself is NOT extended with an `assetRef` field — that would
 * couple the domain-agnostic World Model to "things can have files," which
 * isn't true for a zone or a sensor. Instead the asset reference travels in
 * `metadata.assetRef` (an untyped bag, exactly what metadata is for), and
 * world-to-scene.ts reads it back out to populate the render-layer
 * `SceneEntity.assetRef` that already existed for this exact purpose
 * (design-engine's own Scene entities have used it since Fase 12).
 */
import type { DesignRecord } from "../design-engine/versioning";
import type { AssetVersionRecord } from "../asset-engine/types";
import type { WorldEntity, WorldPosition } from "./types";

export function designToWorldEntity(design: DesignRecord, asset: AssetVersionRecord, position: WorldPosition = { x: 0, y: 0, z: 0 }): WorldEntity {
  const dims = design.spec.dimensions;
  return {
    id: `design-${design.id}`,
    type: design.spec.type.toLowerCase(),
    name: design.name,
    position,
    dimensions: dims ? { width: dims.width, height: dims.height ?? 3, depth: dims.length } : undefined,
    properties: { domain: design.spec.domain, designVersion: design.version, status: design.status.toLowerCase() },
    relations: [],
    metadata: { assetRef: asset.filePath, designId: design.id, assetVersion: asset.version, generator: asset.metadata.generator },
  };
}
