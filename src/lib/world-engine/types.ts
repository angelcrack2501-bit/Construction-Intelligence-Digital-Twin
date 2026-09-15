/**
 * Semantic World Model (AI World Engine, Fase 32) — the domain-agnostic core
 * every world (a construction campus, a creative robot scene, a naval
 * concept ship) is built from. Deliberately independent of React, Three.js,
 * R3F, Blender, AND Prisma — no import from any of those appears anywhere in
 * this file. This is a different, higher-level layer than
 * scene-graph/types.ts's `Scene`/`SceneEntity` (which already exist purely
 * to describe "how to render something that's already geometry"): a
 * WorldEntity describes a thing that EXISTS in a simulated world — it has no
 * notion of a mesh, primitive, or material, only position/dimensions/
 * properties/relationships. `worldToScene.ts` is the seam that turns a
 * WorldState into a renderable `Scene`, exactly the same "domain layer never
 * imports the render layer" discipline design-engine/geometry.ts already
 * established for DesignSpecification -> GeometrySpecification.
 *
 * Every type here is plain, JSON-serializable data (no class instances, no
 * Map/Set/Date inside the value types) — required for `WorldState` to be
 * stored as `stateJson` in Prisma (world-persistence.ts) and diffed/replayed
 * deterministically without any custom (de)serialization logic.
 */

export type WorldRelationType =
  | "contains"
  | "connectedTo"
  | "locatedIn"
  | "dependsOn"
  | "adjacentTo"
  | "occupies"
  | "observes"
  | "blocks"
  | "routesTo";

export interface WorldRelation {
  type: WorldRelationType;
  targetId: string;
}

export interface WorldPosition {
  x: number;
  y: number;
  z: number;
}

export interface WorldDimensions {
  width: number;
  height: number;
  depth: number;
}

/** Free-form scalar property bag — capacity, status, color, speed, whatever a domain needs. Deliberately not typed per-domain (that would mean a schema change per new domain, exactly the coupling the mission's "World Core + Domain Plugin" split forbids). */
export type WorldPropertyValue = string | number | boolean;

export interface WorldEntity {
  id: string;
  /** Free-form, e.g. "terrain" | "building" | "road" | "zone" | "vehicle" | "agent" | "sensor" | "ship" | "hull" — the engine does not gate on a fixed list, same philosophy as DesignSpecification.domain/type. */
  type: string;
  name: string;
  position: WorldPosition;
  dimensions?: WorldDimensions;
  properties: Record<string, WorldPropertyValue>;
  relations: WorldRelation[];
  metadata: Record<string, unknown>;
}

/** The complete state of a world at one instant — what a WorldSnapshot freezes, and what a SimulationStep produces a new one of. */
export interface WorldState {
  entities: WorldEntity[];
}

export interface WorldRecord {
  id: string;
  name: string;
  domain: string;
  createdAt: string;
}

export interface WorldSnapshotRecord {
  id: string;
  worldId: string;
  version: number;
  parentVersionId: string | null;
  state: WorldState;
  changeSummary?: string;
  createdAt: string;
}

export function findWorldEntity(state: WorldState, id: string): WorldEntity | null {
  return state.entities.find((e) => e.id === id) ?? null;
}

export function relationsFrom(state: WorldState, id: string): WorldRelation[] {
  return findWorldEntity(state, id)?.relations ?? [];
}

/** Every entity that has a relation of the given type pointing AT `targetId` — the inverse direction from relationsFrom, e.g. "what contains this entity" rather than "what does this entity contain." */
export function relationsTo(state: WorldState, targetId: string, type?: WorldRelationType): WorldEntity[] {
  return state.entities.filter((e) => e.relations.some((r) => r.targetId === targetId && (!type || r.type === type)));
}
