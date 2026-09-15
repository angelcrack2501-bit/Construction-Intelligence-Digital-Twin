/**
 * Material Engine (Fase 9) — semantic, addressable material assignment:
 * `room.surface = material`, not just one global finish per whole design.
 * Lives entirely inside the Design Specification Engine's own data (the
 * NEW `surfaceMaterials` map on DesignSpecification, see types.ts) — it
 * does NOT touch or extend `UnitFinishSelection` (the OLD, unit-wide
 * finish system the exterior Twin/interior dollhouse views use). Those two
 * systems address genuinely different things (an existing, seeded
 * construction unit vs. a design still being drafted) and merging them
 * would be exactly the kind of premature unification the brief warns
 * against — this keeps the existing material switcher working unmodified.
 */
import type { DesignSpecification, MaterialKind, MaterialRef } from "./types";
import { findComponent } from "./types";

export type SurfaceName = "floor" | "wall" | "cabinetry";
const VALID_SURFACES: SurfaceName[] = ["floor", "wall", "cabinetry"];

/**
 * Real Material Pipeline (Fase 30) — physically-motivated PBR hints per
 * semantic material kind, expressed with the vocabulary glTF's
 * pbrMetallicRoughness, Three.js's MeshStandardMaterial, AND Blender's
 * Principled BSDF all already share (roughness/metallic/opacity are not an
 * accidental coupling to one renderer — they're the common denominator all
 * three use). `transmission`/`ior` are glass-only physical properties, also
 * expressible in glTF via KHR_materials_transmission and in Blender's
 * Principled BSDF's Transmission Weight/IOR inputs. This is the ONE place
 * that decides what each kind physically looks like; scripts/blender-
 * generate.py reads these same numbers rather than hardcoding its own guess
 * per kind, so the Blender export and any future Three.js live-preview stay
 * in sync by construction, not by coincidence.
 */
export interface MaterialPreset {
  roughness: number;
  metallic: number;
  opacity?: number;
  transmission?: number;
  ior?: number;
}

export const MATERIAL_KIND_PRESETS: Record<MaterialKind, MaterialPreset> = {
  paint: { roughness: 0.9, metallic: 0.0 },
  wood: { roughness: 0.55, metallic: 0.0 },
  marble: { roughness: 0.15, metallic: 0.0 },
  concrete: { roughness: 0.95, metallic: 0.0 },
  glass: { roughness: 0.02, metallic: 0.0, opacity: 0.15, transmission: 0.95, ior: 1.45 },
  metal: { roughness: 0.25, metallic: 1.0 },
  fabric: { roughness: 1.0, metallic: 0.0 },
  ceramic: { roughness: 0.3, metallic: 0.0 },
};

/** The default kind for a MaterialRef that predates Fase 30 (flat color, no metalness/transmission) — see MaterialRefSchema's `kind` doc comment. */
export const DEFAULT_MATERIAL_KIND: MaterialKind = "paint";

export function resolveMaterialPreset(material: MaterialRef): MaterialPreset {
  return MATERIAL_KIND_PRESETS[material.kind ?? DEFAULT_MATERIAL_KIND];
}

export function surfaceMaterialPath(componentId: string, surface: SurfaceName): string {
  return `${componentId}.${surface}`;
}

export interface AssignSurfaceMaterialResult {
  spec: DesignSpecification;
  path: string;
}

/**
 * Assigns a material to one component's surface. Never invents the target:
 * throws if `componentId` doesn't exist in the spec, or `surface` isn't one
 * of the three known surface kinds — a silent no-op here would look
 * identical to "it worked" from the caller's side, which is exactly the
 * kind of accepted-but-ignored change the brief explicitly forbids for
 * material commands.
 */
export function assignSurfaceMaterial(
  spec: DesignSpecification,
  componentId: string,
  surface: SurfaceName,
  materialKey: string,
  material: MaterialRef
): AssignSurfaceMaterialResult {
  if (!VALID_SURFACES.includes(surface)) throw new Error(`Unknown surface "${surface}" — expected one of ${VALID_SURFACES.join(", ")}.`);
  if (!findComponent(spec, componentId)) throw new Error(`No component with id "${componentId}" exists in this design.`);

  const path = surfaceMaterialPath(componentId, surface);
  return {
    spec: {
      ...spec,
      materials: { ...spec.materials, [materialKey]: material },
      surfaceMaterials: { ...spec.surfaceMaterials, [path]: materialKey },
    },
    path,
  };
}

/** Reads back the resolved MaterialRef (if any) for a component's surface — what geometry.ts calls when building that surface's geometry node. */
export function resolveSurfaceMaterial(spec: DesignSpecification, componentId: string, surface: SurfaceName): MaterialRef | null {
  const key = spec.surfaceMaterials[surfaceMaterialPath(componentId, surface)];
  if (!key) return null;
  return spec.materials[key] ?? null;
}
