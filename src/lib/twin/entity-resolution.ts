/**
 * Entity Resolution — a standalone boundary between "words in a sentence"
 * and "a specific domain entity", pulled out of scene-command-parser.ts so
 * it can be swapped for a real NLU/LLM resolver later without touching every
 * caller. Today it's the same class of deterministic keyword matching as the
 * rest of this codebase's "AI" — see that file's header comment — just
 * factored into its own module because resolving WHICH room a sentence means
 * is a conceptually different job from deciding WHAT action to take on it.
 *
 * WHY THIS EXISTS NOW: the brief's target flow is "cambia la pared de la
 * habitación principal a gris" — resolve room -> resolve wall -> change
 * material. The material system doesn't support a per-room wall color yet
 * (UnitFinishSelection has exactly one wallColor for the whole unit — see
 * finish-selection.ts), so this sprint does NOT wire a fake per-room
 * material change. What it DOES wire end-to-end and honestly is the room
 * resolution + selection half of that flow — "muéstrame la habitación
 * principal" now really selects that Room (see scene-command-parser.ts's
 * "select-room" action and UnitInteriorView's handling of it), which
 * exercises the exact same resolve-a-reference -> real Prisma entity path a
 * future per-room material command would reuse. The remaining gap (per-room
 * material persistence) is a schema question, not a resolution one, and is
 * called out as follow-up work rather than faked here.
 */
import type { RoomType } from "./rooms";

const ROOM_KEYWORDS: [RoomType, RegExp][] = [
  ["BEDROOM", /habitaci[oó]n\s+principal|master\s*bedroom|dormitorio\s+principal|habitaci[oó]n|bedroom|dormitorio/i],
  ["KITCHEN", /cocina|kitchen/i],
  ["BATHROOM", /ba[ñn]o|bathroom/i],
  ["LIVING_ROOM", /sala(\s+de\s+estar)?|living\s*room|living\b/i],
];

/** Resolves a free-text reference like "la habitación principal" or "the kitchen" to one of the 4 Prisma RoomTypes this unit's dollhouse view knows about. Returns null when nothing matches — callers must treat that as "no reference found", never guess. */
export function resolveRoomReference(text: string): RoomType | null {
  for (const [type, pattern] of ROOM_KEYWORDS) {
    if (pattern.test(text)) return type;
  }
  return null;
}
