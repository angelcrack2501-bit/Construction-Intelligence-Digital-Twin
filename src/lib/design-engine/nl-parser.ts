/**
 * Deterministic natural-language -> DesignSpecification parser for the
 * FIRST domain example (apartments) — the same "regex/keywords, not an
 * LLM" philosophy as everything else in this codebase labeled AI (see
 * copilot.ts, scene-command-parser.ts). This is intentionally scoped to one
 * domain: the DesignSpecification schema itself is domain-agnostic (see
 * types.ts), but nothing here claims to understand "quiero un robot con
 * brazos más largos" — that would need its own parser, not a generalization
 * of this one, exactly the way scene-command-parser.ts's finish vocabulary
 * doesn't generalize to robots either. Extending to a second domain means
 * adding a second parser module, not stretching regexes to cover everything.
 */
import type { DesignComponent, DesignSpecification, MaterialKind } from "./types";
import { assignSurfaceMaterial, type SurfaceName } from "./material-engine";

const NUMBER_WORDS: Record<string, number> = { una: 1, un: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

function parseCount(text: string, pattern: RegExp): number | null {
  const m = text.match(pattern);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  if (raw in NUMBER_WORDS) return NUMBER_WORDS[raw];
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

interface RoomAllocation {
  id: string;
  type: string;
  label: string;
  areaFraction: number;
}

function buildRoomPlan(bedroomCount: number): RoomAllocation[] {
  const plan: RoomAllocation[] = [
    { id: "living_room", type: "room", label: "Sala", areaFraction: 0.3 },
    { id: "kitchen", type: "room", label: "Cocina", areaFraction: 0.15 },
    { id: "bathroom", type: "room", label: "Baño", areaFraction: 0.08 },
  ];
  const remaining = 1 - plan.reduce((sum, r) => sum + r.areaFraction, 0);
  const perBedroom = bedroomCount > 0 ? remaining / bedroomCount : 0;
  for (let i = 1; i <= bedroomCount; i++) {
    plan.push({ id: `bedroom_${i}`, type: "room", label: bedroomCount === 1 ? "Habitación" : `Habitación ${i}`, areaFraction: perBedroom });
  }
  return plan;
}

/** Converts an area-fraction plan into concrete component dimensions given the building's total footprint — a fixed 1:1.15 aspect ratio per room, deterministic, not aesthetically tuned. */
function allocateDimensions(plan: RoomAllocation[], footprintWidth: number, footprintLength: number): DesignComponent[] {
  const totalArea = footprintWidth * footprintLength;
  return plan.map((r) => {
    const area = totalArea * r.areaFraction;
    const width = Math.sqrt(area / 1.15);
    const length = area / width;
    return {
      id: r.id,
      type: r.type,
      label: r.label,
      dimensions: { width: Math.round(width * 10) / 10, length: Math.round(length * 10) / 10, unit: "m" as const },
    };
  });
}

/**
 * Recognizes: "quiero un apartamento de N habitaciones en W x L metros" (and
 * loose variants — "un depa de 2 cuartos, 6 por 10 metros", English phrasing,
 * decimal dimensions). Returns null when it can't confidently extract both a
 * bedroom count and a footprint — it never guesses a missing number.
 */
export function parseApartmentIntent(text: string): DesignSpecification | null {
  const q = text.toLowerCase();
  if (!/apartamento|apartment|depa\b|departamento|flat\b/.test(q)) return null;

  const bedroomCount = parseCount(q, /(\d+|una|un|dos|tres|cuatro|cinco|seis)\s*(habitaci[oó]n|habitaciones|cuarto|cuartos|dormitor|bedroom)/);
  const dims = q.match(/(\d+(?:[.,]\d+)?)\s*(?:x|×|por|by)\s*(\d+(?:[.,]\d+)?)\s*(m|metros|meters)?/);
  if (bedroomCount === null || !dims) return null;

  const width = Number(dims[1].replace(",", "."));
  const length = Number(dims[2].replace(",", "."));
  const plan = buildRoomPlan(bedroomCount);
  const components = allocateDimensions(plan, width, length);

  return {
    domain: "architecture",
    type: "Apartment",
    identity: { name: `Apartamento ${bedroomCount} habitaci${bedroomCount === 1 ? "ón" : "ones"}` },
    dimensions: { width, length, unit: "m" },
    components,
    relationships: [],
    materials: {},
    surfaceMaterials: {},
    behaviors: [],
    metadata: { generatedFrom: "nl-parser", sourceText: text },
  };
}

type RoomResolver = (spec: DesignSpecification, match: RegExpMatchArray | null) => DesignComponent | undefined;
const ROOM_LABEL_KEYWORDS: [RegExp, RoomResolver][] = [
  [/sala|living|estar/i, (spec) => spec.components.find((c) => c.id === "living_room")],
  [/cocina|kitchen/i, (spec) => spec.components.find((c) => c.id === "kitchen")],
  [/ba[ñn]o|bathroom/i, (spec) => spec.components.find((c) => c.id === "bathroom")],
  [/habitaci[oó]n\s+principal|master\s*bedroom|dormitorio\s+principal/i, (spec) => spec.components.find((c) => c.id === "bedroom_1")],
  // An explicit number ("habitación 2") must resolve to THAT bedroom specifically, or to
  // nothing at all if it doesn't exist — never silently fall back to a different bedroom.
  [/habitaci[oó]n\s*(\d+)|bedroom\s*(\d+)/i, (spec, match) => {
    const n = match?.[1] ?? match?.[2];
    return n ? spec.components.find((c) => c.id === `bedroom_${n}`) : undefined;
  }],
  [/habitaci[oó]n|dormitor|bedroom/i, (spec) => spec.components.find((c) => c.id.startsWith("bedroom"))],
];

/** Resolves "la sala"/"la cocina"/"habitación 2"/etc. against an EXISTING spec's real components — shared by revision and material-assignment parsing so both address rooms the exact same way. Returns undefined rather than guessing when nothing matches. */
export function resolveRoomComponent(text: string, spec: DesignSpecification): DesignComponent | undefined {
  const q = text.toLowerCase();
  const found = ROOM_LABEL_KEYWORDS.map(([pattern, resolve]) => ({ resolve, match: q.match(pattern) })).find((r) => r.match);
  return found ? found.resolve(spec, found.match) : undefined;
}

const GROW_PATTERN = /m[aá]s\s+grande|bigger|larger|agranda|ampl[ií]a/i;
const SHRINK_PATTERN = /m[aá]s\s+peque[ñn]a|m[aá]s\s+chica|smaller|reduce|achica/i;
const SCALE_FACTOR = { grow: 1.3, shrink: 0.75 } as const;

export interface RevisionResult {
  spec: DesignSpecification;
  changeSummary: string;
}

/**
 * Recognizes "haz la <habitación> más grande/pequeña" against an EXISTING
 * spec (so it can resolve "la sala" to the actual living_room component
 * already in the design, not invent one). Returns null when it can't
 * resolve both a target room and a direction — same "never guess" rule as
 * the rest of the parser.
 */
export function parseApartmentRevision(text: string, currentSpec: DesignSpecification): RevisionResult | null {
  const q = text.toLowerCase();
  const direction: "grow" | "shrink" | null = GROW_PATTERN.test(q) ? "grow" : SHRINK_PATTERN.test(q) ? "shrink" : null;
  if (!direction) return null;

  const target = resolveRoomComponent(q, currentSpec);
  if (!target || !target.dimensions) return null;

  const factor = SCALE_FACTOR[direction];
  const newComponents = currentSpec.components.map((c) =>
    c.id === target.id && c.dimensions
      ? { ...c, dimensions: { ...c.dimensions, width: Math.round(c.dimensions.width * factor * 10) / 10, length: Math.round(c.dimensions.length * factor * 10) / 10 } }
      : c
  );

  return {
    spec: { ...currentSpec, components: newComponents, metadata: { ...currentSpec.metadata, generatedFrom: "nl-parser", sourceText: text } },
    changeSummary: `${target.label} ${direction === "grow" ? "agrandada" : "reducida"} (${text})`,
  };
}

const SURFACE_KEYWORDS: [RegExp, SurfaceName][] = [
  [/piso|suelo|floor/i, "floor"],
  [/pared|paredes|muro|muros|wall/i, "wall"],
  [/mes[oó]n|gabinete|cabinetry|countertop/i, "cabinetry"],
];

/**
 * Fixed material/color vocabulary (Fase 9, extended Fase 30 with real
 * material `kind`s — marble/wood/concrete/glass/metal/fabric/ceramic get a
 * physically distinct PBR preset via material-engine.ts's
 * MATERIAL_KIND_PRESETS, not just a flat color swatch). Same "never guess"
 * rule as the rest of this parser: an unrecognized name means no match, not
 * a best-effort default. Plain colors (gris/blanco/negro/beige) carry no
 * `kind` — they resolve to "paint" via resolveMaterialPreset's default,
 * exactly the old Fase 9 behavior.
 */
const MATERIAL_KEYWORDS: [RegExp, string, string, MaterialKind?][] = [
  [/gris|gray|grey/i, "Gris", "#9ca3af"],
  [/blanc[oa]/i, "Blanco", "#f8fafc"],
  [/negr[oa]|black/i, "Negro", "#1e293b"],
  [/beige/i, "Beige", "#e8ddc8"],
  [/m[aá]rmol|marble/i, "Mármol", "#e5e0d8", "marble"],
  [/madera|wood/i, "Madera", "#8a5a2b", "wood"],
  [/concreto|cemento|concrete/i, "Concreto", "#9c9c94", "concrete"],
  [/vidrio|cristal|glass/i, "Vidrio", "#cfe8e8", "glass"],
  [/met[aá]lico|acero|metal/i, "Metal", "#b0b3b8", "metal"],
  [/tela|textil|fabric/i, "Tela", "#c9b79c", "fabric"],
  [/cer[aá]mica|ceramic/i, "Cerámica", "#eef0ea", "ceramic"],
  [/pintura|paint/i, "Pintura", "#f1f1ea", "paint"],
];

/**
 * Recognizes Fase 9's semantic material command: "<surface> de <room> a
 * <color>" (in either order — "el piso de la cocina a mármol" or "cambia la
 * pared de la sala a gris"). Requires a resolvable room, a recognized
 * surface, AND a recognized color; missing any one of the three returns
 * null rather than guessing which room/surface/color was meant.
 */
export function parseMaterialAssignment(text: string, currentSpec: DesignSpecification): RevisionResult | null {
  const q = text.toLowerCase();
  const surfaceMatch = SURFACE_KEYWORDS.find(([pattern]) => pattern.test(q));
  const materialMatch = MATERIAL_KEYWORDS.find(([pattern]) => pattern.test(q));
  const target = resolveRoomComponent(q, currentSpec);
  if (!surfaceMatch || !materialMatch || !target) return null;

  const [, surface] = surfaceMatch;
  const [, colorLabel, colorHex, kind] = materialMatch;
  const materialKey = `${target.id}_${surface}_${colorLabel.toLowerCase()}`;

  const { spec } = assignSurfaceMaterial(currentSpec, target.id, surface, materialKey, { label: colorLabel, colorHex, ...(kind ? { kind } : {}) });
  return {
    spec: { ...spec, metadata: { ...spec.metadata, generatedFrom: "nl-parser", sourceText: text } },
    changeSummary: `${target.label} → ${surface} en ${colorLabel.toLowerCase()} (${text})`,
  };
}
