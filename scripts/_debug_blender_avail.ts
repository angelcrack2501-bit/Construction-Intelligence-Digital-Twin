import { BlenderGeometryProvider } from "../src/lib/design-engine/blender-adapter";

async function main() {
  const p = new BlenderGeometryProvider();
  console.log("checking availability...");
  const avail = await p.isAvailable();
  console.log("available:", avail);
}

main().catch((e) => console.error("ERROR", e));
