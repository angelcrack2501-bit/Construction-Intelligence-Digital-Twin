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
