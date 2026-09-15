/**
 * World Snapshot Diff — answers "what changed between v1 and v2" (Fase 32,
 * mission section 5) as structured data, never a prose guess: every change
 * is derived by directly comparing two real WorldState objects, field by
 * field. An entity can appear in more than one change (e.g. MOVED and
 * PROPERTY_CHANGED both, if a scenario both relocated and re-flagged a
 * building) — that is intentional, not a bug, since each change type
 * describes a different, independently-true fact about what happened to it.
 */
import type { WorldEntity, WorldPosition, WorldRelation, WorldState } from "./types";

export type WorldDiffChangeType = "ADDED" | "REMOVED" | "MOVED" | "PROPERTY_CHANGED" | "RELATIONSHIP_CHANGED" | "MODIFIED";

export interface WorldDiffChange {
  type: WorldDiffChangeType;
  entityId: string;
  entityName: string;
  details: Record<string, unknown>;
}

export interface WorldDiffResult {
  changes: WorldDiffChange[];
}

function positionsEqual(a: WorldPosition, b: WorldPosition): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function relationKey(r: WorldRelation): string {
  return `${r.type}:${r.targetId}`;
}

function diffEntity(before: WorldEntity, after: WorldEntity): WorldDiffChange[] {
  const changes: WorldDiffChange[] = [];

  if (!positionsEqual(before.position, after.position)) {
    changes.push({ type: "MOVED", entityId: after.id, entityName: after.name, details: { from: before.position, to: after.position } });
  }

  const propKeys = new Set([...Object.keys(before.properties), ...Object.keys(after.properties)]);
  const propertyChanges: Record<string, { from: unknown; to: unknown }> = {};
  for (const key of propKeys) {
    if (before.properties[key] !== after.properties[key]) {
      propertyChanges[key] = { from: before.properties[key], to: after.properties[key] };
    }
  }
  if (Object.keys(propertyChanges).length > 0) {
    changes.push({ type: "PROPERTY_CHANGED", entityId: after.id, entityName: after.name, details: propertyChanges });
  }

  const beforeRelations = new Set(before.relations.map(relationKey));
  const afterRelations = new Set(after.relations.map(relationKey));
  const addedRelations = after.relations.filter((r) => !beforeRelations.has(relationKey(r)));
  const removedRelations = before.relations.filter((r) => !afterRelations.has(relationKey(r)));
  if (addedRelations.length > 0 || removedRelations.length > 0) {
    changes.push({ type: "RELATIONSHIP_CHANGED", entityId: after.id, entityName: after.name, details: { added: addedRelations, removed: removedRelations } });
  }

  if (before.name !== after.name || before.type !== after.type) {
    changes.push({ type: "MODIFIED", entityId: after.id, entityName: after.name, details: { from: { name: before.name, type: before.type }, to: { name: after.name, type: after.type } } });
  }

  return changes;
}

export function diffWorldStates(before: WorldState, after: WorldState): WorldDiffResult {
  const beforeById = new Map(before.entities.map((e) => [e.id, e]));
  const afterById = new Map(after.entities.map((e) => [e.id, e]));
  const changes: WorldDiffChange[] = [];

  for (const entity of after.entities) {
    if (!beforeById.has(entity.id)) {
      changes.push({ type: "ADDED", entityId: entity.id, entityName: entity.name, details: { entity } });
    }
  }
  for (const entity of before.entities) {
    if (!afterById.has(entity.id)) {
      changes.push({ type: "REMOVED", entityId: entity.id, entityName: entity.name, details: { entity } });
    }
  }
  for (const entity of after.entities) {
    const previous = beforeById.get(entity.id);
    if (previous) changes.push(...diffEntity(previous, entity));
  }

  return { changes };
}
