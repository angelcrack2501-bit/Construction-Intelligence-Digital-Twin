/**
 * Bakes stable domain identity into public/models/gemelo_digital_demo.glb.
 *
 * THE CONTRACT this script exists to fulfil (see src/lib/twin/scene-object.ts
 * for the full rationale): a Blender-authored asset should carry its own
 * domain metadata, not rely on the app re-deriving it from a fragile object
 * name at every load. glTF's `extras` field is the spec-sanctioned place for
 * exactly this kind of custom application data, and three.js's GLTFLoader
 * copies each node's `extras` straight into the loaded `Object3D.userData`
 * — so once this script has run, ApartmentModel.tsx gets `objectId`,
 * `category`, `roomHint` and `materialSlot` for free at load time, no
 * re-classification needed in the browser.
 *
 * THE LONGER-TERM PIPELINE THIS STANDS IN FOR: ideally, whoever models the
 * next apartment in Blender sets a `domain_object_id` custom property on
 * each object directly (Object Properties -> Custom Properties), and ticks
 * "Custom Properties" on glTF export — Blender's exporter carries custom
 * properties into `extras` automatically, no post-processing needed. This
 * script is the bridge for the CURRENT asset, which predates that
 * convention: it derives the same `extras` shape from the existing object
 * names via the single classifier in scene-object.ts, so the contract is
 * identical either way from the app's point of view. It is idempotent and
 * safe to re-run (e.g. after a fresh export that still uses the old naming
 * convention, before the Blender-side custom-property step is adopted).
 *
 * Usage: npx tsx scripts/annotate-apartment-glb.ts
 */
import fs from "fs";
import path from "path";
import { parseGlb, writeGlb, type GltfNodeLike } from "../src/lib/twin/glb-inspect";
import { classifyApartmentNode } from "../src/lib/twin/scene-object";

const GLB_PATH = path.resolve(__dirname, "../public/models/gemelo_digital_demo.glb");
const MANIFEST_PATH = path.resolve(__dirname, "../public/models/gemelo_digital_demo.manifest.json");

function main() {
  const raw = fs.readFileSync(GLB_PATH);
  const parsed = parseGlb(raw);
  const nodes = (parsed.json.nodes as GltfNodeLike[] | undefined) ?? [];

  const manifestEntries: Record<string, unknown> = {};
  let annotated = 0;

  for (const node of nodes) {
    if (!node.name) continue;
    const descriptor = classifyApartmentNode(node.name);
    node.extras = {
      ...(node.extras ?? {}),
      objectId: descriptor.objectId,
      category: descriptor.category,
      roomHint: descriptor.roomHint,
      materialSlot: descriptor.materialSlot,
      selectable: descriptor.selectable,
      typology: descriptor.typology,
    };
    manifestEntries[descriptor.objectId] = { ...descriptor };
    annotated++;
  }

  const newGlb = writeGlb(parsed, parsed.json);
  fs.writeFileSync(GLB_PATH, newGlb);

  fs.writeFileSync(
    MANIFEST_PATH,
    JSON.stringify(
      {
        generatedBy: "scripts/annotate-apartment-glb.ts",
        generatedAt: new Date().toISOString(),
        sourceAsset: "gemelo_digital_demo.glb",
        objectCount: annotated,
        objects: manifestEntries,
      },
      null,
      2
    )
  );

  console.log(`Annotated ${annotated} nodes in ${path.basename(GLB_PATH)}.`);
  console.log(`File size: ${(raw.length / 1024 / 1024).toFixed(2)}MB -> ${(newGlb.length / 1024 / 1024).toFixed(2)}MB`);
  console.log(`Manifest written to ${path.basename(MANIFEST_PATH)}.`);
}

main();
