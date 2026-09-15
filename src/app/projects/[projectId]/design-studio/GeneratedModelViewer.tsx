"use client";

import { Suspense } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, useGLTF } from "@react-three/drei";

/**
 * Renders the REAL GLB that generateGeometryAction() produced via Blender —
 * this is the P0 loop closing visually: what the user sees here is not a
 * re-interpretation of the DesignSpecification, it's the literal exported
 * file, loaded the same way GltfUnitModel.tsx loads any other real asset in
 * this app.
 */
function Model({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}

export function GeneratedModelViewer({ url }: { url: string }) {
  return (
    <div className="h-72 w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <Canvas camera={{ position: [10, 8, 10], fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[6, 10, 4]} intensity={0.9} />
        <Suspense fallback={null}>
          <Model url={url} />
        </Suspense>
        <OrbitControls makeDefault />
      </Canvas>
    </div>
  );
}
