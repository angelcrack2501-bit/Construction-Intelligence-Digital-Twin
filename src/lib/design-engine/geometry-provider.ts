/**
 * Geometry Provider boundary (Fase 8.1 / P0) — the seam between an abstract
 * `GeometrySpecification` and something that actually produces a real,
 * loadable 3D file. `BlenderGeometryProvider` (blender-adapter.ts) is the
 * one REAL implementation today, chosen and justified in that file's header
 * comment. This interface exists so a second provider (a pure-JS glTF
 * writer, a future CAD exporter) could be added later without touching any
 * caller — but per the brief's explicit "no proveedores ficticios," no
 * second implementation is stubbed out here just to look complete.
 */
import type { GeometrySpecification } from "./geometry";
import type { MaterialRef } from "./types";

export interface GeometryGenerationResult {
  outputPath: string;
  objectCount: number;
  objectIds: string[];
  generator: string;
}

export interface GeometryProvider {
  readonly id: string;
  /** A real capability check — actually attempts to run the underlying tool, never just "is the code present." */
  isAvailable(): Promise<boolean>;
  generate(geometry: GeometrySpecification, materials: Record<string, MaterialRef>, outputPath: string): Promise<GeometryGenerationResult>;
}
