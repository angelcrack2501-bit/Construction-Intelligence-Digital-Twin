/**
 * User-chosen cosmetic finish preferences for one unit. Deliberately
 * separate from every cost/schedule table — saving a wall color never
 * touches CostLine or ActivitySnapshot rows, matching the brief's explicit
 * requirement that customization not alter budget or schedule.
 */
import { prisma } from "../prisma";

export const WALL_COLORS = ["White", "Concrete Gray", "Warm Beige"] as const;
export const FLOOR_TYPES = ["Porcelain Tile", "Laminate Wood", "Ceramic"] as const;
export const CABINETRY_FINISHES = ["Oak Wood", "Glossy White", "Dark Melamine"] as const;

export type WallColor = (typeof WALL_COLORS)[number];
export type FloorType = (typeof FLOOR_TYPES)[number];
export type CabinetryFinish = (typeof CABINETRY_FINISHES)[number];

export interface FinishSelection {
  wallColor: WallColor;
  floorType: FloorType;
  cabinetryFinish: CabinetryFinish;
}

const DEFAULT_FINISH: FinishSelection = {
  wallColor: "White",
  floorType: "Porcelain Tile",
  cabinetryFinish: "Oak Wood",
};

export async function getFinishSelection(elementId: string): Promise<FinishSelection> {
  const row = await prisma.unitFinishSelection.findUnique({ where: { elementId } });
  if (!row) return DEFAULT_FINISH;
  return {
    wallColor: row.wallColor as WallColor,
    floorType: row.floorType as FloorType,
    cabinetryFinish: row.cabinetryFinish as CabinetryFinish,
  };
}

export async function saveFinishSelection(elementId: string, selection: FinishSelection): Promise<void> {
  await prisma.unitFinishSelection.upsert({
    where: { elementId },
    create: { elementId, ...selection },
    update: { ...selection },
  });
}
