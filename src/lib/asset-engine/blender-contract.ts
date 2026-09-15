/**
 * Blender Contract validator (Fase 7) — reuses the existing identity layer
 * (scene-object.ts, glb-inspect.ts, annotate-apartment-glb.ts) rather than
 * rebuilding it; this file only adds the missing piece: a real, runnable
 * check that an asset actually satisfies the contract those files define,
 * with a readable report — not just code that assumes it does.
 *
 * What this checks against the RAW glTF JSON (not just re-deriving from
 * names, which would always "pass" trivially): every node's baked `extras`
 * (if present) are internally consistent AND match what the classifier
 * would derive from its current name — catching exactly the failure mode
 * that caused this project's original regression: a Blender rename (or a
 * fresh re-export) leaving stale/missing metadata behind silently.
 */
import { parseGlb, type GltfNodeLike } from "../twin/glb-inspect";
import { classifyApartmentNode, type ObjectCategory, type MaterialSlot } from "../twin/scene-object";
import type { RoomType } from "../twin/rooms";

export interface AssetValidationIssue {
  severity: "error" | "warning";
  code:
    | "missing_object_id"
    | "duplicate_object_id"
    | "unclassified_object"
    | "invalid_category"
    | "invalid_material_slot"
    | "stale_metadata";
  objectId?: string;
  sourceName?: string;
  message: string;
}

export interface AssetValidationReport {
  valid: boolean;
  objectCount: number;
  duplicateIds: number;
  unclassifiedObjects: number;
  invalidMetadata: number;
  staleMetadata: number;
  issues: AssetValidationIssue[];
  summary: string;
}

const VALID_CATEGORIES: ObjectCategory[] = ["wall", "floor", "furniture", "fixture", "structure", "amenity", "light"];
const VALID_MATERIAL_SLOTS: (MaterialSlot | null)[] = ["floor", "wall", "cabinetry", null];
const VALID_ROOM_HINTS: (RoomType | null)[] = ["LIVING_ROOM", "KITCHEN", "BEDROOM", "BATHROOM", null];

/** Validates a .glb buffer against the identity contract every apartment-style asset in this engine must satisfy. Framework-agnostic (no DOM/three.js needed) so it can run in a plain Node script or a test, same as glb-inspect.ts. */
export function validateApartmentGlb(buf: Buffer): AssetValidationReport {
  const { json } = parseGlb(buf);
  const nodes = (json.nodes as GltfNodeLike[] | undefined) ?? [];

  const issues: AssetValidationIssue[] = [];
  const seenIds = new Map<string, string>(); // objectId -> first sourceName that used it
  let unclassifiedObjects = 0;
  let invalidMetadata = 0;
  let staleMetadata = 0;
  let evaluated = 0;

  for (const node of nodes) {
    const sourceName = node.name ?? "";
    const derived = classifyApartmentNode(sourceName || "(unnamed)");
    const extras = node.extras as Record<string, unknown> | undefined;

    if (!sourceName) {
      issues.push({ severity: "error", code: "missing_object_id", sourceName, message: "Node has no name at all — cannot derive or verify any identity for it." });
      invalidMetadata++;
      continue;
    }

    evaluated++;
    const objectId = typeof extras?.objectId === "string" ? extras.objectId : derived.objectId;

    const existing = seenIds.get(objectId);
    if (existing) {
      issues.push({ severity: "error", code: "duplicate_object_id", objectId, sourceName, message: `objectId "${objectId}" is also used by "${existing}".` });
    } else {
      seenIds.set(objectId, sourceName);
    }

    if (derived.category === "structure" && !extras?.category) {
      unclassifiedObjects++;
      issues.push({ severity: "warning", code: "unclassified_object", objectId, sourceName, message: `"${sourceName}" matched no specific rule — falls back to generic "structure".` });
    }

    if (extras) {
      const category = extras.category;
      const materialSlot = (extras.materialSlot ?? null) as unknown;
      const roomHint = (extras.roomHint ?? null) as unknown;

      if (typeof category !== "string" || !VALID_CATEGORIES.includes(category as ObjectCategory)) {
        invalidMetadata++;
        issues.push({ severity: "error", code: "invalid_category", objectId, sourceName, message: `extras.category "${String(category)}" is not one of ${VALID_CATEGORIES.join(", ")}.` });
      }
      if (!VALID_MATERIAL_SLOTS.includes(materialSlot as MaterialSlot | null)) {
        invalidMetadata++;
        issues.push({ severity: "error", code: "invalid_material_slot", objectId, sourceName, message: `extras.materialSlot "${String(materialSlot)}" is not valid.` });
      }
      if (!VALID_ROOM_HINTS.includes(roomHint as RoomType | null)) {
        invalidMetadata++;
        issues.push({ severity: "error", code: "invalid_material_slot", objectId, sourceName, message: `extras.roomHint "${String(roomHint)}" is not a known RoomType.` });
      }

      // Stale-metadata check: does the baked extras still match what the
      // classifier would derive from the CURRENT name? A mismatch means the
      // object was renamed in Blender after the last annotation pass — the
      // exact silent-drift failure mode this validator exists to catch.
      if (extras.objectId !== derived.objectId || extras.category !== derived.category || (extras.roomHint ?? null) !== derived.roomHint) {
        staleMetadata++;
        issues.push({
          severity: "warning",
          code: "stale_metadata",
          objectId,
          sourceName,
          message: `Baked extras no longer match this name's current classification — re-run the annotation script.`,
        });
      }
    }
  }

  const duplicateIds = issues.filter((i) => i.code === "duplicate_object_id").length;
  const valid = issues.every((i) => i.severity !== "error");

  return {
    valid,
    objectCount: evaluated,
    duplicateIds,
    unclassifiedObjects,
    invalidMetadata,
    staleMetadata,
    issues,
    summary: `Asset ${valid ? "valid" : "INVALID"} — ${evaluated} objects, ${duplicateIds} duplicate IDs, ${unclassifiedObjects} unclassified objects, ${invalidMetadata} invalid metadata${staleMetadata > 0 ? `, ${staleMetadata} stale metadata warnings` : ""}.`,
  };
}
