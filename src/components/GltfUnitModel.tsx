"use client";

import { Suspense } from "react";
import { useGLTF } from "@react-three/drei";

/**
 * Infrastructure for loading a real professional 3D asset (.glb/.gltf
 * exported from Revit, Archicad, Blender, SketchUp, …) in place of the
 * procedural dollhouse geometry.
 *
 * Nothing in this project currently points at a real file — there is no
 * .glb/.gltf anywhere in the repo, so this component is deliberately not
 * wired into the live render tree. The procedural rooms in
 * UnitInteriorScene stay the source of truth for now, since that's where
 * the real per-room construction-progress data actually lives; a loaded
 * mesh has no built-in way to know which of its named nodes correspond to
 * which Prisma Room/Element record.
 *
 * To activate once a real asset exists: drop it under /public (e.g.
 * /public/models/unit-8a.glb) and render
 *   <GltfUnitModel url="/models/unit-8a.glb" />
 * inside a scene. Call `preloadGltfUnitModel(url)` once (e.g. at module
 * scope of the page that will need it) to start the fetch early.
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
