"use client";

import { useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, ContactShadows, Bounds, Center } from "@react-three/drei";
import { GltfUnitModel } from "./GltfUnitModel";
import { LIGHTING_RIGS, type LightingMood } from "./scene-presets";

const MODEL_URL = "/models/pbr-showcase-sofa.glb";

/**
 * A small, self-contained PBR reference viewer proving the real glTF
 * loading pipeline (useGLTF, genuine PBR materials — sheen/specular/
 * material variants) against a real third-party asset — see
 * /public/models/ATTRIBUTION.md for the model's CC-BY-4.0 credit.
 *
 * Deliberately separate from the main tower/unit scene: this model has no
 * Prisma unit/room/MEP data behind it, so it never replaces or interferes
 * with the data-driven views. It shares the AI Copilot Bridge's lighting
 * mood (a real, working connection point) but not material/camera
 * commands, which are scoped to actual finish selections elsewhere.
 */
export function PbrShowcaseViewer({ lightingMood }: { lightingMood: LightingMood }) {
  const [visible, setVisible] = useState(false);
  const rig = LIGHTING_RIGS[lightingMood];

  return (
    <div className="space-y-2">
      <button
        onClick={() => setVisible((v) => !v)}
        className="w-full rounded-md bg-slate-100 px-2 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200"
      >
        {visible ? "Ocultar vista de referencia PBR" : "Mostrar vista de referencia PBR"}
      </button>
      {visible && (
        <div className="h-40 overflow-hidden rounded-md border border-slate-200">
          <Canvas camera={{ position: [1.6, 1.1, 1.8], fov: 40 }}>
            <color attach="background" args={[rig.background]} />
            <ambientLight intensity={rig.ambientIntensity} color={rig.ambientColor} />
            <directionalLight position={[3, 5, 2]} intensity={rig.sunIntensity} color={rig.sunColor} />
            <directionalLight position={[-2, 2, -2]} intensity={rig.fillIntensity} color={rig.fillColor} />
            <Bounds fit clip observe margin={1.3}>
              <Center>
                <GltfUnitModel url={MODEL_URL} />
              </Center>
            </Bounds>
            <ContactShadows position={[0, -0.01, 0]} opacity={0.5} scale={4} blur={1.6} far={2} />
            <OrbitControls makeDefault minDistance={0.6} maxDistance={5} />
          </Canvas>
        </div>
      )}
      <p className="text-[10px] leading-tight text-slate-400">
        Modelo real (glTF-Binary, CC-BY-4.0 — ver public/models/ATTRIBUTION.md). Demuestra el pipeline de carga PBR; no está asociado a
        ninguna unidad de este proyecto.
      </p>
    </div>
  );
}
