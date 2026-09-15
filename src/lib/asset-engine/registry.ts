/**
 * Asset Engine registry (Fase 6) — real identity for a media file,
 * independent of its filename. Every registered version is append-only
 * (same rule as Design versioning): registering version 2 never deletes or
 * mutates version 1's row, so anything that captured an old version's id
 * keeps working.
 */
import { prisma } from "../prisma";
import type { AssetRecord, AssetVersionRecord, AssetSource, AssetVersionMetadata } from "./types";

function toAssetRecord(row: { id: string; assetKey: string; name: string; category: string; createdAt: Date }): AssetRecord {
  return { id: row.id, assetKey: row.assetKey, name: row.name, category: row.category, createdAt: row.createdAt.toISOString() };
}

function toVersionRecord(row: {
  id: string;
  assetId: string;
  version: number;
  source: string;
  format: string;
  filePath: string;
  checksum: string;
  objectCount: number | null;
  metadataJson: string;
  createdAt: Date;
  asset: { assetKey: string };
}): AssetVersionRecord {
  return {
    id: row.id,
    assetId: row.assetId,
    assetKey: row.asset.assetKey,
    version: row.version,
    source: row.source as AssetSource,
    format: row.format,
    filePath: row.filePath,
    checksum: row.checksum,
    objectCount: row.objectCount,
    metadata: JSON.parse(row.metadataJson),
    createdAt: row.createdAt.toISOString(),
  };
}

/** Idempotent: returns the existing Asset row if `assetKey` is already registered instead of erroring, so a registration script can be re-run safely. */
export async function ensureAsset(input: { assetKey: string; name: string; category: string }): Promise<AssetRecord> {
  const existing = await prisma.asset.findUnique({ where: { assetKey: input.assetKey } });
  if (existing) return toAssetRecord(existing);
  const created = await prisma.asset.create({ data: input });
  return toAssetRecord(created);
}

/** Registers a new version under an asset. Version numbers auto-increment (1 for the first version of a key). If the given checksum matches the CURRENT latest version's checksum exactly, this is a no-op that returns the existing version — re-running a registration script against an unchanged file never creates duplicate version rows. */
export async function registerAssetVersion(input: {
  assetKey: string;
  source: AssetSource;
  format: string;
  filePath: string;
  checksum: string;
  objectCount?: number;
  metadata?: AssetVersionMetadata;
}): Promise<AssetVersionRecord> {
  const asset = await prisma.asset.findUniqueOrThrow({ where: { assetKey: input.assetKey } });
  const latest = await prisma.assetVersion.findFirst({ where: { assetId: asset.id }, orderBy: { version: "desc" }, include: { asset: true } });

  if (latest && latest.checksum === input.checksum) return toVersionRecord(latest);

  const created = await prisma.assetVersion.create({
    data: {
      assetId: asset.id,
      version: (latest?.version ?? 0) + 1,
      source: input.source,
      format: input.format,
      filePath: input.filePath,
      checksum: input.checksum,
      objectCount: input.objectCount,
      metadataJson: JSON.stringify(input.metadata ?? {}),
    },
    include: { asset: true },
  });
  return toVersionRecord(created);
}

export async function getLatestAssetVersion(assetKey: string): Promise<AssetVersionRecord | null> {
  const asset = await prisma.asset.findUnique({ where: { assetKey } });
  if (!asset) return null;
  const latest = await prisma.assetVersion.findFirst({ where: { assetId: asset.id }, orderBy: { version: "desc" }, include: { asset: true } });
  return latest ? toVersionRecord(latest) : null;
}

export async function listAssetVersions(assetKey: string): Promise<AssetVersionRecord[]> {
  const asset = await prisma.asset.findUnique({ where: { assetKey } });
  if (!asset) return [];
  const rows = await prisma.assetVersion.findMany({ where: { assetId: asset.id }, orderBy: { version: "asc" }, include: { asset: true } });
  return rows.map(toVersionRecord);
}

export async function listAssets(): Promise<AssetRecord[]> {
  const rows = await prisma.asset.findMany({ orderBy: { createdAt: "asc" } });
  return rows.map(toAssetRecord);
}
