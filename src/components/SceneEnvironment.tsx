"use client";

import { Environment, Lightformer } from "@react-three/drei";

/**
 * Purely procedural, local, zero-network HDRI-equivalent environment map —
 * still real image-based lighting (PBR materials pick up genuine
 * reflections/highlights from it, not a flat color), just synthesized
 * on the GPU instead of fetched as a photo.
 *
 * A photographic preset (drei's `<Environment preset="city">`) was tried
 * here first, since that's what gives the most photorealistic reflections.
 * It was reverted: `useEnvironment`'s loader rejects its promise on a
 * failed fetch, and that rejection surfaces as an unhandled async error —
 * not a synchronous throw during render — so no React error boundary
 * (tried: an explicit one right around it) can actually catch it. That
 * failure is reproducible today against drei's CDN (raw.githubusercontent.com
 * returned 503 repeatedly in testing) and would show every visitor a hard
 * Next.js error overlay in dev, or a silent console error in production,
 * for a purely cosmetic reflection upgrade. The procedural version below
 * already reads well (warm key + cool fill + soft floor bounce) and has no
 * failure mode at all.
 */
export function SceneEnvironment() {
  return (
    <Environment resolution={128}>
      <Lightformer intensity={2} color="#ffedd5" position={[0, 8, 6]} scale={[10, 5, 1]} />
      <Lightformer intensity={0.6} color="#e0f2fe" position={[-8, 4, -6]} rotation={[0, Math.PI / 2, 0]} scale={[8, 8, 1]} />
      <Lightformer intensity={0.4} color="#ffffff" position={[0, -6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
    </Environment>
  );
}
