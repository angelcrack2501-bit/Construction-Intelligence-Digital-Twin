import type { WallColor, FloorType, CabinetryFinish } from "./finish-selection";

export const WALL_COLOR_HEX: Record<WallColor, string> = {
  White: "#f8fafc",
  "Concrete Gray": "#9ca3af",
  "Warm Beige": "#e8ddc8",
};

export const FLOOR_COLOR_HEX: Record<FloorType, string> = {
  "Porcelain Tile": "#e5e7eb",
  "Laminate Wood": "#b98a52",
  Ceramic: "#cdd6c8",
};

export const CABINETRY_COLOR_HEX: Record<CabinetryFinish, string> = {
  "Oak Wood": "#a9743f",
  "Glossy White": "#f5f5f5",
  "Dark Melamine": "#3f3630",
};

export interface MaterialPhysicalProps {
  roughness: number;
  metalness: number;
}

/**
 * Real PBR parameters per finish option — this is what the "Live Material
 * Switcher" actually swaps at click time, not just a flat color. A glossy
 * lacquered cabinet and a matte oak one need different roughness/metalness,
 * not just a different hue, to read as different materials under the HDRI.
 */
export const WALL_MATERIAL_PROPS: Record<WallColor, MaterialPhysicalProps> = {
  White: { roughness: 0.85, metalness: 0 },
  "Concrete Gray": { roughness: 0.95, metalness: 0.04 },
  "Warm Beige": { roughness: 0.8, metalness: 0 },
};

export const FLOOR_MATERIAL_PROPS: Record<FloorType, MaterialPhysicalProps> = {
  "Porcelain Tile": { roughness: 0.12, metalness: 0.05 },
  "Laminate Wood": { roughness: 0.45, metalness: 0 },
  Ceramic: { roughness: 0.3, metalness: 0 },
};

export const CABINETRY_MATERIAL_PROPS: Record<CabinetryFinish, MaterialPhysicalProps> = {
  "Oak Wood": { roughness: 0.55, metalness: 0 },
  "Glossy White": { roughness: 0.08, metalness: 0.1 },
  "Dark Melamine": { roughness: 0.2, metalness: 0.06 },
};
