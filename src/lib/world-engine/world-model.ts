/**
 * Pure state-transition functions over WorldState — every function here
 * returns a NEW WorldState rather than mutating its argument, the same
 * append-only discipline as design-engine/versioning.ts's Design rows. This
 * is what `applyWorldCommand` (command.ts) and the Simulation Engine
 * (simulation.ts) both build on: neither ever hand-rolls "find the entity
 * and mutate its position" — they call these functions, so there is exactly
 * one place that knows how to change a world.
 */
import type { WorldDimensions, WorldEntity, WorldPosition, WorldPropertyValue, WorldRelation, WorldState } from "./types";

export function addEntity(state: WorldState, entity: WorldEntity): WorldState {
  if (state.entities.some((e) => e.id === entity.id)) {
    throw new Error(`An entity with id "${entity.id}" already exists in this world.`);
  }
  return { entities: [...state.entities, entity] };
}

export function removeEntity(state: WorldState, id: string): WorldState {
  if (!state.entities.some((e) => e.id === id)) {
    throw new Error(`No entity with id "${id}" exists in this world.`);
  }
  // Also strips any relation elsewhere in the world that pointed at the
  // removed entity — an orphaned relation targeting a deleted id would make
  // every later diff/traversal silently lie about what the world contains.
  return {
    entities: state.entities.filter((e) => e.id !== id).map((e) => ({ ...e, relations: e.relations.filter((r) => r.targetId !== id) })),
  };
}

function requireEntity(state: WorldState, id: string): WorldEntity {
  const entity = state.entities.find((e) => e.id === id);
  if (!entity) throw new Error(`No entity with id "${id}" exists in this world.`);
  return entity;
}

export function moveEntity(state: WorldState, id: string, position: WorldPosition): WorldState {
  requireEntity(state, id);
  return { entities: state.entities.map((e) => (e.id === id ? { ...e, position } : e)) };
}

/** Adds a delta to an entity's current position — what "muévelo 10 metros al norte" means once resolved to a command, as opposed to moveEntity's absolute placement. */
export function translateEntity(state: WorldState, id: string, delta: Partial<WorldPosition>): WorldState {
  const entity = requireEntity(state, id);
  const position: WorldPosition = { x: entity.position.x + (delta.x ?? 0), y: entity.position.y + (delta.y ?? 0), z: entity.position.z + (delta.z ?? 0) };
  return moveEntity(state, id, position);
}

export function resizeEntity(state: WorldState, id: string, dimensions: WorldDimensions): WorldState {
  requireEntity(state, id);
  return { entities: state.entities.map((e) => (e.id === id ? { ...e, dimensions } : e)) };
}

export function setEntityProperty(state: WorldState, id: string, key: string, value: WorldPropertyValue): WorldState {
  requireEntity(state, id);
  return { entities: state.entities.map((e) => (e.id === id ? { ...e, properties: { ...e.properties, [key]: value } } : e)) };
}

export function addRelation(state: WorldState, id: string, relation: WorldRelation): WorldState {
  const entity = requireEntity(state, id);
  requireEntity(state, relation.targetId);
  if (entity.relations.some((r) => r.type === relation.type && r.targetId === relation.targetId)) return state; // idempotent, not an error — re-declaring the same relation is a no-op
  return { entities: state.entities.map((e) => (e.id === id ? { ...e, relations: [...e.relations, relation] } : e)) };
}

export function removeRelation(state: WorldState, id: string, relation: WorldRelation): WorldState {
  requireEntity(state, id);
  return {
    entities: state.entities.map((e) =>
      e.id === id ? { ...e, relations: e.relations.filter((r) => !(r.type === relation.type && r.targetId === relation.targetId)) } : e
    ),
  };
}

export function cloneState(state: WorldState): WorldState {
  return JSON.parse(JSON.stringify(state)) as WorldState;
}
