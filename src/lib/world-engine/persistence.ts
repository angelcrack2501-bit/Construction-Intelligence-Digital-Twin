/**
 * World persistence — Prisma-backed, same append-only discipline as
 * design-engine/versioning.ts: a WorldSnapshot is NEVER updated in place,
 * `appendSnapshot` always inserts a new row chained via parentVersionId.
 * This is the only file in world-engine/ that imports Prisma — everything
 * else (types.ts, world-model.ts, diff.ts, command.ts) stays free of any
 * database dependency, so the domain logic is testable and reusable without
 * a database in play at all (see their own .test.ts files, none of which
 * touch prisma).
 */
import { prisma } from "../prisma";
import { requireId } from "../db-safety";
import type { WorldRecord, WorldSnapshotRecord, WorldState } from "./types";

function toWorldRecord(row: { id: string; name: string; domain: string; createdAt: Date }): WorldRecord {
  return { id: row.id, name: row.name, domain: row.domain, createdAt: row.createdAt.toISOString() };
}

function toSnapshotRecord(row: { id: string; worldId: string; version: number; parentVersionId: string | null; stateJson: string; changeSummary: string | null; createdAt: Date }): WorldSnapshotRecord {
  return {
    id: row.id,
    worldId: row.worldId,
    version: row.version,
    parentVersionId: row.parentVersionId,
    state: JSON.parse(row.stateJson) as WorldState,
    changeSummary: row.changeSummary ?? undefined,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Creates a new World AND its version-1 snapshot in one call — a World with zero snapshots would be an invalid, half-created object no caller should ever be able to observe. */
export async function createWorld(name: string, domain: string, initialState: WorldState): Promise<{ world: WorldRecord; snapshot: WorldSnapshotRecord }> {
  const world = await prisma.world.create({ data: { name, domain } });
  const snapshot = await prisma.worldSnapshot.create({
    data: { worldId: world.id, version: 1, parentVersionId: null, stateJson: JSON.stringify(initialState), changeSummary: "Initial world state" },
  });
  return { world: toWorldRecord(world), snapshot: toSnapshotRecord(snapshot) };
}

export async function getWorld(worldId: string): Promise<WorldRecord | null> {
  const row = await prisma.world.findUnique({ where: { id: requireId(worldId, "worldId") } });
  return row ? toWorldRecord(row) : null;
}

export async function listWorlds(): Promise<WorldRecord[]> {
  const rows = await prisma.world.findMany({ orderBy: { createdAt: "desc" } });
  return rows.map(toWorldRecord);
}

export async function getSnapshot(snapshotId: string): Promise<WorldSnapshotRecord | null> {
  const row = await prisma.worldSnapshot.findUnique({ where: { id: requireId(snapshotId, "snapshotId") } });
  return row ? toSnapshotRecord(row) : null;
}

/** The current head of a world's version chain — the state every NL command / scenario baseline operates on unless a specific historical version was asked for. */
export async function getLatestSnapshot(worldId: string): Promise<WorldSnapshotRecord | null> {
  const row = await prisma.worldSnapshot.findFirst({ where: { worldId: requireId(worldId, "worldId") }, orderBy: { version: "desc" } });
  return row ? toSnapshotRecord(row) : null;
}

export async function listSnapshots(worldId: string): Promise<WorldSnapshotRecord[]> {
  const rows = await prisma.worldSnapshot.findMany({ where: { worldId: requireId(worldId, "worldId") }, orderBy: { version: "asc" } });
  return rows.map(toSnapshotRecord);
}

/** Appends a new snapshot chained to `parentVersionId` — this is the ONLY way a world's state ever advances; there is no updateSnapshot()/mutateSnapshot() anywhere in this module. */
export async function appendSnapshot(worldId: string, parentVersionId: string, newState: WorldState, changeSummary: string): Promise<WorldSnapshotRecord> {
  const parent = await prisma.worldSnapshot.findUniqueOrThrow({ where: { id: requireId(parentVersionId, "parentVersionId") } });
  const snapshot = await prisma.worldSnapshot.create({
    data: { worldId: requireId(worldId, "worldId"), version: parent.version + 1, parentVersionId: parent.id, stateJson: JSON.stringify(newState), changeSummary },
  });
  return toSnapshotRecord(snapshot);
}
