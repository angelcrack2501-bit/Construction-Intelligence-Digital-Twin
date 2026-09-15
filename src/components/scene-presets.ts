/** Shared vocabulary between the exterior tower scene and the unit-interior dollhouse scene. */

export const LIGHTING_MOODS = ["Día cálido", "Atardecer", "Nocturno"] as const;
export type LightingMood = (typeof LIGHTING_MOODS)[number];

export interface LightingRig {
  ambientColor: string;
  ambientIntensity: number;
  sunColor: string;
  sunIntensity: number;
  fillColor: string;
  fillIntensity: number;
  background: string;
}

/** Real, functioning light rigs — switching mood actually changes the THREE.js lights driving the render, not just a CSS filter. */
export const LIGHTING_RIGS: Record<LightingMood, LightingRig> = {
  "Día cálido": {
    ambientColor: "#fff8f0",
    ambientIntensity: 0.7,
    sunColor: "#fff1e0",
    sunIntensity: 0.95,
    fillColor: "#e0f2fe",
    fillIntensity: 0.3,
    background: "#eef1f5",
  },
  Atardecer: {
    ambientColor: "#ffe0c2",
    ambientIntensity: 0.55,
    sunColor: "#ff9d5c",
    sunIntensity: 1.1,
    fillColor: "#7c6ba8",
    fillIntensity: 0.35,
    background: "#f2ded0",
  },
  Nocturno: {
    ambientColor: "#3b4a6b",
    ambientIntensity: 0.35,
    sunColor: "#c8d6ff",
    sunIntensity: 0.4,
    fillColor: "#1e293b",
    fillIntensity: 0.5,
    background: "#0f172a",
  },
};

/**
 * Cosmetic-only "typology" preview: this codebase's units are all seeded with
 * the same real 4-room layout (see ROOM_DEFS in src/lib/twin/rooms.ts), so
 * these labels don't yet correspond to distinct floor plans in the database.
 * Picking one flies the camera to, and opens, a real existing unit as an
 * illustrative example — it's a navigation shortcut, not a claim that this
 * project's units actually come in three sizes.
 */
export const TYPOLOGIES = [
  { id: "A", label: "Tipología A — Loft / 1 Habitación" },
  { id: "B", label: "Tipología B — 2 Habitaciones" },
  { id: "C", label: "Tipología C — 3 Habitaciones / Familiar" },
] as const;
export type TypologyId = (typeof TYPOLOGIES)[number]["id"];

export type CinematicView = "facade" | "pool" | "interior";
export type MepLayerName = "structure" | "electrical" | "hydro";

/**
 * A structured, machine-actionable instruction the AI Copilot Bridge can emit
 * alongside its natural-language answer — e.g. "put dark wood floors, sunset
 * light, and take me to the pool" becomes three of these. The copilot parses
 * commands with the same deterministic keyword matching as its Q&A intents
 * (see askProject in copilot.ts) — it is not an LLM interpreting arbitrary
 * phrasing, just a wider vocabulary of recognized instructions.
 */
export type SceneAction =
  | { kind: "floor"; value: import("@/lib/twin/finish-selection").FloorType }
  | { kind: "wall"; value: import("@/lib/twin/finish-selection").WallColor }
  | { kind: "cabinetry"; value: import("@/lib/twin/finish-selection").CabinetryFinish }
  | { kind: "lighting"; value: LightingMood }
  | { kind: "view"; value: CinematicView }
  | { kind: "layer"; layer: MepLayerName; enabled: boolean }
  | { kind: "xray"; enabled: boolean }
  | { kind: "showroom"; enabled: boolean }
  /** Selects a real Room by type inside the interior dollhouse view — the entity-resolution.ts boundary's one fully-wired action today (see that file's header for why a per-room material change isn't wired yet). Only meaningful in "interior" mode; exterior mode has no single unit selected to resolve a room within. */
  | { kind: "select-room"; room: import("@/lib/twin/rooms").RoomType };
