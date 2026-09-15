/**
 * Registers the real gemelo_digital_demo.glb in the Asset Engine (Fase 6),
 * running it through the Blender Contract validator (Fase 7) first and
 * embedding the validation summary in the version's metadata. Idempotent —
 * re-running this after the file hasn't changed is a no-op (same checksum);
 * re-running it after re-annotating/re-exporting creates a new version.
 *
 * Usage: npx tsx scripts/register-apartment-asset.ts
 */
import fs from "fs";
import path from "path";
import { computeChecksum } from "../src/lib/asset-engine/checksum";
import { validateApartmentGlb } from "../src/lib/asset-engine/blender-contract";
import { ensureAsset, registerAssetVersion } from "../src/lib/asset-engine/registry";
import { prisma } from "../src/lib/prisma";

const GLB_PATH = path.resolve(__dirname, "../public/models/gemelo_digital_demo.glb");
const ASSET_KEY = "gemelo-digital-demo";

async function main() {
  const buf = fs.readFileSync(GLB_PATH);
  const checksum = computeChecksum(buf);
  const report = validateApartmentGlb(buf);

  console.log(report.summary);
  if (!report.valid) {
    for (const issue of report.issues.filter((i) => i.severity === "error")) console.error(" -", issue.message);
    throw new Error("Refusing to register an invalid asset — fix the errors above first.");
  }

  await ensureAsset({ assetKey: ASSET_KEY, name: "Apartment interior (Blender)", category: "architecture-model" });
  const version = await registerAssetVersion({
    assetKey: ASSET_KEY,
    source: "blender-export",
    format: "glb",
    filePath: "/models/gemelo_digital_demo.glb",
    checksum,
    objectCount: report.objectCount,
    metadata: {
      validation: { valid: report.valid, errorCount: report.issues.filter((i) => i.severity === "error").length, warningCount: report.issues.filter((i) => i.severity === "warning").length },
    },
  });

  console.log(`Registered as ${ASSET_KEY} v${version.version} (checksum ${checksum.slice(0, 12)}...).`);
}

main().finally(() => prisma.$disconnect());
