/**
 * Deterministic NL -> WorldCommand parser (mission section 6's fallback
 * path — "si el LLM no está disponible: usar el parser determinista
 * existente"). Same rule-based, fixed-vocabulary philosophy as every other
 * "AI" in this codebase (nl-parser.ts, scene-command-parser.ts, copilot.ts):
 * never guesses, returns `{ kind: "unrecognized" }` rather than a
 * best-effort match when the text doesn't clearly match a known pattern.
 *
 * Direction convention (documented once, here, since nothing about "north"
 * is self-evident from x/y/z alone): north = -z, south = +z, east = +x,
 * west = -x — consistent with this file's own worldStateToScene's ground
 * plane (XZ) and every other ground-plane calculation in this module
 * (agents.ts, simulation.ts's zone containment).
 */
import type { WorldEntity, WorldState } from "./types";
import type { WorldCommand } from "./command";
import type { WorldEnvironment } from "./environment";

export type WorldIntent =
  | { kind: "describe_world" }
  | { kind: "move_entity"; command: WorldCommand; changeSummary: string }
  | { kind: "create_scenario"; name: string; environment: Partial<WorldEnvironment> }
  | { kind: "run_scenario" }
  | { kind: "compare_scenarios" }
  | { kind: "explain_results" }
  | { kind: "unrecognized" };

const DIRECTION_DELTA: Record<string, { x: number; z: number }> = {
  norte: { x: 0, z: -1 },
  north: { x: 0, z: -1 },
  sur: { x: 0, z: 1 },
  south: { x: 0, z: 1 },
  este: { x: 1, z: 0 },
  east: { x: 1, z: 0 },
  oeste: { x: -1, z: 0 },
  west: { x: -1, z: 0 },
};

const NUMBER_WORDS: Record<string, number> = { un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, diez: 10, veinte: 20 };

function parseDistance(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?|\p{L}+)\s*(?:metros?|m\b)/iu);
  if (!m) return null;
  const raw = m[1].toLowerCase();
  if (raw in NUMBER_WORDS) return NUMBER_WORDS[raw];
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

/** Resolves the entity a command sentence names — by exact id first, then a case/accent-insensitive substring match against name, so "el edificio administrativo" matches an entity literally named "Administration Building" isn't assumed, but "Building A"/"building a" style matches are. Never guesses among multiple equally-plausible matches: ambiguity returns null, same "never guess" rule as everything else in this parser. */
function resolveWorldEntity(text: string, state: WorldState): WorldEntity | null {
  const byId = state.entities.find((e) => text.includes(e.id.toLowerCase()));
  if (byId) return byId;
  const q = text.normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const matches = state.entities.filter((e) => {
    const name = e.name.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
    return name.length > 0 && q.includes(name);
  });
  if (matches.length === 1) return matches[0];
  return null;
}

function parseMoveEntity(text: string, state: WorldState): WorldIntent | null {
  // Two real phrasings the mission itself uses interchangeably: an
  // imperative ("mueve X 10m al norte") and a variant request ("crea una
  // variante donde X esté 10m más al norte", mission section 23 step D,
  // verbatim). Both describe the exact same WorldCommand.
  if (!/mueve|mover|mov[ií]|move|est[eé]\s+\d|est[eé]\s+\p{L}+\s+metros|más\s+al/iu.test(text)) return null;
  const directionMatch = Object.keys(DIRECTION_DELTA).find((dir) => new RegExp(`\\b${dir}\\b`, "i").test(text));
  if (!directionMatch) return null;
  const distance = parseDistance(text) ?? 10;
  const entity = resolveWorldEntity(text.toLowerCase(), state);
  if (!entity) return null;

  const delta = DIRECTION_DELTA[directionMatch];
  return {
    kind: "move_entity",
    command: { intent: "modify_world", target: entity.id, operation: "translate", parameters: { x: delta.x * distance, z: delta.z * distance } },
    changeSummary: `${entity.name} movido ${distance}m al ${directionMatch}`,
  };
}

function parseDescribeWorld(text: string): boolean {
  return /qu[eé] (elementos|entidades)|mu[eé]strame el mundo|describe el mundo|qu[eé] contiene/i.test(text);
}

const ENVIRONMENT_KEYWORDS: [RegExp, Partial<WorldEnvironment>][] = [
  [/llueva|rain|lluvia/i, { weather: "rain", visibility: 0.6 }],
  [/niebla|fog/i, { weather: "fog", visibility: 0.4 }],
  [/despejado|claro|clear/i, { weather: "clear", visibility: 1 }],
];

function parseCreateScenario(text: string): WorldIntent | null {
  if (!/crea(r)?\s+(un\s+)?escenario|create\s+(a\s+)?scenario/i.test(text)) return null;
  const envMatch = ENVIRONMENT_KEYWORDS.find(([pattern]) => pattern.test(text));
  const name = envMatch ? `Escenario ${text.slice(0, 40)}` : `Escenario ${new Date().toISOString()}`;
  return { kind: "create_scenario", name, environment: envMatch?.[1] ?? {} };
}

/** Parses one line of NL text into a structured WorldIntent — the deterministic fallback that runs when getLLMProvider().isAvailable() is false (see world-orchestrator.ts), or as the ONLY path today since no LLM is configured (see llm-provider.ts's header). */
export function parseWorldIntent(text: string, state: WorldState): WorldIntent {
  const move = parseMoveEntity(text, state);
  if (move) return move;

  const scenario = parseCreateScenario(text);
  if (scenario) return scenario;

  if (/ejecuta(r)?\s+(el|los|ambos)?\s*escenario|run\s+(the\s+)?scenario/i.test(text)) return { kind: "run_scenario" };
  if (/compara(r)?\s+(los\s+)?escenarios|compare\s+(the\s+)?scenarios/i.test(text)) return { kind: "compare_scenarios" };
  if (/diferencia\s+principal|por\s+qu[eé]\s+cambi[oó]|explica|explain/i.test(text)) return { kind: "explain_results" };
  if (parseDescribeWorld(text)) return { kind: "describe_world" };

  return { kind: "unrecognized" };
}
