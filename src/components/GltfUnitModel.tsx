"use client";

import { Suspense } from "react";
import { useGLTF } from "@react-three/drei";

/**
 * Loads a real .glb/.gltf asset via useGLTF — genuinely wired and in use
 * (see PbrShowcaseViewer.tsx), not just infrastructure. What it is NOT: a
 * replacement for the procedural dollhouse geometry. There is no real
 * professional export (Revit/Archicad/Blender/SketchUp) of any unit in this
 * project, and a generic downloaded mesh has no built-in way to know which
 * of its named nodes correspond to which Prisma Room/Element record — the
 * procedural rooms in UnitInteriorScene stay the source of truth for real
 * per-room construction-progress data. This component is used today only
 * for a self-contained, clearly-labeled PBR reference viewer (a real
 * CC-BY-licensed furniture model, see /public/models/ATTRIBUTION.md) that
 * proves the loading pipeline works, without pretending it's tied to any
 * specific unit.
 *
 * To point it at a real per-unit export later: drop the file under /public
 * and render <GltfUnitModel url="/models/your-file.glb" /> inside a scene.
 * Call `preloadGltfUnitModel(url)` once (e.g. at module scope of the page
 * that will need it) to start the fetch early.
 */
function GltfModel({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}

export function GltfUnitModel({ url }: { url?: string }) {
  if (!url) return null;
  return (
    <Suspense fallback={null}>
      <GltfModel url={url} />
    </Suspense>
  );
}

export function preloadGltfUnitModel(url: string) {
  useGLTF.preload(url);
}
