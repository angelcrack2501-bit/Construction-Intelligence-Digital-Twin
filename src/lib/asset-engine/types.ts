/** Asset Engine domain types (Fase 6) — mirrors the Prisma Asset/AssetVersion rows as plain, JSON-deserialized records. */
export type AssetSource = "blender-export" | "generated" | "external" | "procedural";

export interface AssetVersionMetadata {
  dimensions?: { width?: number; length?: number; height?: number; unit?: "m" | "cm" | "mm" };
  materials?: string[];
  /** Populated when this version was checked with the Fase 7 Blender Contract validator — see blender-contract.ts. Optional because not every asset (e.g. a plain texture) goes through that validator. */
  validation?: { valid: boolean; errorCount: number; warningCount: number };
  [key: string]: unknown;
}

export interface AssetRecord {
  id: string;
  assetKey: string;
  name: string;
  category: string;
  createdAt: string;
}

export interface AssetVersionRecord {
  id: string;
  assetId: string;
  assetKey: string;
  version: number;
  source: AssetSource;
  format: string;
  filePath: string;
  checksum: string;
  objectCount: number | null;
  metadata: AssetVersionMetadata;
  createdAt: string;
}
