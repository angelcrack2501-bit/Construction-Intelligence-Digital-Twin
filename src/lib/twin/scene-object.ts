/**
 * Stable object identity for real (Blender-authored) 3D assets — the "Entity
 * <-> SceneObject" boundary the interior dollhouse view was missing.
 *
 * THE PROBLEM THIS FILE SOLVES: swapping the procedural per-room boxes for a
 * real glTF export (see ApartmentModel.tsx) silently deleted per-room click
 * selection, because nothing in that swap gave each mesh a *domain* identity
 * — only a Blender object name. Names are exactly the kind of identity the
 * brief warns against ("A_Piso", "B_Muro_Ext_0"): they describe geometry,
 * not what the object MEANS to the twin, and they're one Blender rename away
 * from breaking silently.
 *
 * THE FIX, SCOPED FOR THIS SPRINT: a single deterministic classifier
 * (`classifyApartmentNode`) turns every raw Blender object name into a
 * `SceneObjectDescriptor` — a stable `objectId` plus the domain facts that
 * actually matter (which room it belongs to, whether it's a wall/floor/
 * furniture piece, which material slot it participates in). This is the
 * asset's "manifest": a plain, versioned, fully unit-testable TypeScript
 * module, deliberately NOT a new Prisma table (see the module doc below for
 * why) and deliberately NOT dependent on Blender custom properties existing
 * in the current export (the current .glb has none — see
 * scripts/annotate-apartment-glb.ts for how this manifest is also embedded
 * as real glTF `extras`, so three.js's GLTFLoader hands it back for free as
 * `object3D.userData` at load time, with the raw name kept only as
 * auxiliary metadata, never as the primary key).
 *
 * WHY NOT A NEW Asset/SceneObject/AssetVersion PRISMA TABLE (yet): the
 * addressable objects here are a fixed, versioned property of ONE asset file
 * (151 nodes, 3 baked-in typologies) — not per-project or per-unit rows that
 * vary at runtime. A DB table would just duplicate this manifest for zero
 * query benefit (nothing joins on it relationally; every lookup is
 * "objectId -> descriptor", which a plain Map answers with no round-trip).
 * The identity CONTRACT here (a stable, asset-scoped `objectId` string) is
 * exactly what a future `SceneObject` row would reference as a foreign key
 * if/when a real need shows up — e.g. per-instance state ("this specific
 * placed sofa was swapped for a punch-list item") or tracking multiple asset
 * *versions* over time. Until one of those is real, adding the table is
 * speculative schema, not identity.
 */
import type { RoomType } from "./rooms";
import type { TypologyId } from "@/components/scene-presets";

export type ObjectCategory = "wall" | "floor" | "furniture" | "fixture" | "structure" | "amenity" | "light";

/** Which live material control (see finish-selection.ts) an object's color should follow, if any. Mirrors the procedural scene's Wall/RoomFloor/cabinetry split — same three slots, same meaning. */
export type MaterialSlot = "floor" | "wall" | "cabinetry" | null;

export interface SceneObjectDescriptor {
  /** Stable, asset-scoped identity. NOT the raw Blender name — see module doc. Format: "apartment.<typology>.<slug>". */
  objectId: string;
  /** The raw Blender/glTF node name this was classified from — kept as auxiliary metadata for debugging/traceability only, never used as a lookup key. */
  sourceName: string;
  typology: TypologyId;
  category: ObjectCategory;
  /** Which of the 4 Prisma RoomTypes this object belongs to, if any. Null for shared/structural objects (perimeter walls, the unit's single floor slab, balcony railing) and for amenities the Room model has no type for (pool, balcony) — see the module doc's disclosed limitation. */
  roomHint: RoomType | null;
  materialSlot: MaterialSlot;
  /** Whether this object should register pointer events at all — lights and reference/decor rigs (Blender's own Sol_, Relleno_, Lampara_ lighting presets, intentionally never rendered, see ApartmentModel.tsx) are catalogued but not clickable. */
  selectable: boolean;
  /** Human-readable label for panels/tooltips, derived from the classification, not the raw name. */
  label: string;
}

interface ClassifyRule {
  test: RegExp;
  category: ObjectCategory;
  roomHint: RoomType | null;
  materialSlot: MaterialSlot;
  selectable?: boolean;
  label: string;
}

/**
 * Ordered ruleset — first match wins, so more specific patterns (a bathroom
 * wall) must come before more general ones (any wall). This is the single
 * source of truth for the asset's semantics; both the runtime manifest below
 * and scripts/annotate-apartment-glb.ts (which bakes the same classification
 * into the .glb's `extras`) import from here so the two can never diverge.
 */
const RULES: ClassifyRule[] = [
  // --- Lighting rigs: catalogued, never clickable, never room-scoped (Blender per-mood light presets; the app drives its own live lights instead, see ApartmentModel.tsx's header comment). ---
  { test: /^(Sol|Relleno|Lampara_Interior)/, category: "light", roomHint: null, materialSlot: null, selectable: false, label: "Lighting rig (Blender preset, not rendered)" },

  // --- Bathroom ---
  { test: /_Bano_Muro/, category: "wall", roomHint: "BATHROOM", materialSlot: "wall", label: "Bathroom wall" },
  { test: /_Bano_/, category: "fixture", roomHint: "BATHROOM", materialSlot: null, label: "Bathroom fixture" },

  // --- Kitchen ---
  { test: /_Cocina_(Cubierta|Isla_Cubierta)/, category: "fixture", roomHint: "KITCHEN", materialSlot: "cabinetry", label: "Kitchen countertop" },
  { test: /_Cocina_/, category: "furniture", roomHint: "KITCHEN", materialSlot: "cabinetry", label: "Kitchen cabinetry" },
  { test: /_Acento_Cocina/, category: "fixture", roomHint: "KITCHEN", materialSlot: null, label: "Kitchen accent" },

  // --- Bedroom(s) — every bedroom-hinted object maps to the ONE Prisma
  // BEDROOM room for its unit. Typologies B/C model 2-3 physical bedrooms
  // (Cama_Ppal/Cama_2/Cama_Sec1/Cama_Sec2) but the seeded data model has
  // exactly one BEDROOM row per unit regardless of typology (Tipologia is a
  // cosmetic preview, per scene-presets.ts) — this is a disclosed scope
  // limit, not a bug: all of a typology's bedrooms currently resolve to the
  // same single Prisma Room. ---
  { test: /_(Cama|Closet|Escritorio)/, category: "furniture", roomHint: "BEDROOM", materialSlot: null, label: "Bedroom furniture" },

  // --- Living room / social area ---
  { test: /_(Sofa|Mesa_|Mesa$|TV_Mueble|Balcon|Planta_Sala|Reposera)/, category: "furniture", roomHint: "LIVING_ROOM", materialSlot: null, label: "Living room furniture" },

  // --- Pool / amenity (typology C only) — Room model has no POOL type, so this is deliberately unresolved to a Prisma room (see roomHint: null), catalogued and selectable as a plain amenity. ---
  { test: /_Piscina_/, category: "amenity", roomHint: null, materialSlot: null, label: "Pool (amenity — not bound to a Prisma room)" },
  { test: /_Planta_(?!Sala)/, category: "amenity", roomHint: null, materialSlot: null, label: "Planting (amenity)" },

  // --- The unit's single floor slab (one mesh for the whole apartment — see ApartmentModel.tsx's header comment) ---
  { test: /_Piso$/, category: "floor", roomHint: null, materialSlot: "floor", label: "Unit floor" },

  // --- Perimeter/partition walls, balcony railing, hallway walls — shared structure, not owned by one room. ---
  { test: /_(Muro|Div|Baranda|Pasillo_Muro)/, category: "wall", roomHint: null, materialSlot: "wall", label: "Structural wall" },

  // --- Anything else (e.g. a lone "A_Closet" outside a Cama/Escritorio cluster) — still tracked, still selectable, no room/material binding assumed. ---
  { test: /.*/, category: "structure", roomHint: null, materialSlot: null, label: "Unclassified object" },
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/^[abc]_/, "")
    // A leading "-" before a digit is a meaningful sign (Blender mirrored-pair
    // suffixes like "Mesa_Pata_-1_-1" vs "Mesa_Pata_1_1" for the 4 table legs) —
    // spell it out before the generic cleanup strips it as a mere separator,
    // otherwise "-1" and "1" collapse into the same slug and collide.
    .replace(/-(\d)/g, "neg$1")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Classifies one raw Blender/glTF node name into a stable domain descriptor. Deterministic and pure — same input always yields the same objectId, which is what makes it safe to bake into the .glb and to reference from tests without loading the binary asset. */
export function classifyApartmentNode(sourceName: string): SceneObjectDescriptor {
  const typologyMatch = sourceName.match(/^([ABC])_/);
  const typology = (typologyMatch?.[1] ?? "B") as TypologyId; // lighting-rig nodes have no typology prefix; harmless since they're not room/typology-scoped anyway
  const rule = RULES.find((r) => r.test.test(sourceName))!;
  return {
    objectId: `apartment.${typology}.${slugify(sourceName)}`,
    sourceName,
    typology,
    category: rule.category,
    roomHint: rule.roomHint,
    materialSlot: rule.materialSlot,
    selectable: rule.selectable ?? true,
    label: rule.label,
  };
}

/** Every RoomType the classifier can resolve an object to — used to build per-room hit-volumes (ApartmentModel.tsx) without hardcoding the list twice. */
export const RESOLVABLE_ROOM_HINTS: RoomType[] = ["LIVING_ROOM", "KITCHEN", "BEDROOM", "BATHROOM"];
