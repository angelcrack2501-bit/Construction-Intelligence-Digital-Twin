import { createHash } from "node:crypto";

/** SHA-256 hex digest of a file's bytes — used to detect a silent file swap under the same path/assetKey (a new export replacing the old one without going through registerAssetVersion would otherwise be invisible). */
export function computeChecksum(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}
