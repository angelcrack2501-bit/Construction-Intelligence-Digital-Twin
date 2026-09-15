/**
 * Real-world project assets — files an actual person (the architect, a
 * drone operator) hands us, as opposed to the Design/asset-engine pipeline
 * which tracks geometry OUR OWN Blender export produced from a
 * DesignSpecification. See prisma/schema.prisma's ProjectAsset model.
 */
export type AssetCategory = "MODEL_3D" | "IMAGE" | "VIDEO" | "PLAN_2D" | "OTHER";

const MODEL_3D_EXTENSIONS = new Set(["glb", "gltf", "obj", "fbx"]);
const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "mov", "webm", "avi"]);
const PLAN_2D_EXTENSIONS = new Set(["pdf", "dwg", "dxf"]);

/** Only these can actually be loaded into the Three.js viewer today (three-stdlib ships GLTF/OBJ/FBX loaders); .gltf without its side files isn't handled here but is rare as a single upload. */
export const VIEWABLE_3D_EXTENSIONS = new Set(["glb", "obj", "fbx"]);

export function categoryForFilename(filename: string): AssetCategory {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if (MODEL_3D_EXTENSIONS.has(ext)) return "MODEL_3D";
  if (IMAGE_EXTENSIONS.has(ext)) return "IMAGE";
  if (VIDEO_EXTENSIONS.has(ext)) return "VIDEO";
  if (PLAN_2D_EXTENSIONS.has(ext)) return "PLAN_2D";
  return "OTHER";
}

export function extensionOf(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}

export const CATEGORY_LABEL: Record<AssetCategory, string> = {
  MODEL_3D: "Modelo 3D",
  IMAGE: "Imagen / Render",
  VIDEO: "Video (dron u otro)",
  PLAN_2D: "Plano 2D",
  OTHER: "Otro archivo",
};

/** DWG/DXF are CAD-native formats with no in-browser renderer here — we archive and let the user download them, rather than pretending to preview something we can't. */
export function isPreviewable2DPlan(filename: string): boolean {
  return extensionOf(filename) === "pdf";
}
