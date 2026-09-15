/**
 * Deterministic keyword/phrase matching that turns a scene-control sentence
 * ("dark wood floors, sunset light, take me to the pool") into structured
 * SceneAction instructions — the same rule-based approach as the rest of
 * copilot.ts's intent matching, just with a wider vocabulary. This is NOT an
 * LLM parsing arbitrary phrasing; it recognizes a bounded set of Spanish/
 * English keywords for materials, lighting, camera views, and MEP layers.
 */
import type { SceneAction, MepLayerName } from "@/components/scene-presets";
import { resolveRoomReference } from "./entity-resolution";

interface ParsedCommand {
  actions: SceneAction[];
  /** Human-readable description of each action taken, for the answer text. */
  describedActions: string[];
}

function detectEnabled(text: string, matcher: RegExp): boolean {
  const idx = text.search(matcher);
  if (idx === -1) return true;
  const window = text.slice(Math.max(0, idx - 20), idx + 20);
  if (/oculta|ocultar|hide|desactiva|apaga|apagar|turn off|quita|quitar|sin\s/i.test(window)) return false;
  return true;
}

export function parseSceneCommand(question: string): ParsedCommand | null {
  const q = question;
  const actions: SceneAction[] = [];
  const describedActions: string[] = [];

  // --- Floor finish (anchored to "piso"/"floor" so it doesn't collide with wall/cabinetry colors) ---
  const floorMatch = q.match(/(piso|suelo|floor)[^.,;]{0,25}(madera oscura|dark wood|laminad[oa]|laminate|porcelanato|porcelain|cer[aá]mica|ceramic)/i);
  if (floorMatch) {
    const m = floorMatch[2].toLowerCase();
    const value = /madera|laminad|laminate/.test(m) ? "Laminate Wood" : /porcelan/.test(m) ? "Porcelain Tile" : "Ceramic";
    actions.push({ kind: "floor", value });
    describedActions.push(`piso → ${value}`);
  }

  // --- Wall finish ---
  const wallMatch = q.match(/(pared|paredes|muro|muros|wall|walls)[^.,;]{0,25}(blanc[oa]s?|white|gris(es)?|gray|concrete gray|beige)/i);
  if (wallMatch) {
    const m = wallMatch[2].toLowerCase();
    const value = /gris|gray/.test(m) ? "Concrete Gray" : /beige/.test(m) ? "Warm Beige" : "White";
    actions.push({ kind: "wall", value });
    describedActions.push(`muros → ${value}`);
  }

  // --- Cabinetry / countertop finish ---
  const cabinetryMatch = q.match(
    /(mes[oó]n|gabinete|gabinetes|cocina|cabinet|cabinetry|countertop)[^.,;]{0,30}(roble|oak|blanc[oa]\s*brillante|glossy white|melamina|melamine|dark melamine|negr[oa])/i
  );
  if (cabinetryMatch) {
    const m = cabinetryMatch[2].toLowerCase();
    const value = /roble|oak/.test(m) ? "Oak Wood" : /melamin|negr|dark/.test(m) ? "Dark Melamine" : "Glossy White";
    actions.push({ kind: "cabinetry", value });
    describedActions.push(`mesón/gabinetes → ${value}`);
  }

  // --- Lighting mood ---
  if (/atardecer|sunset|dusk/i.test(q)) {
    actions.push({ kind: "lighting", value: "Atardecer" });
    describedActions.push("iluminación → Atardecer");
  } else if (/nocturn|night\b/i.test(q)) {
    actions.push({ kind: "lighting", value: "Nocturno" });
    describedActions.push("iluminación → Nocturno");
  } else if (/d[ií]a c[aá]lido|warm day|daytime|luz de d[ií]a/i.test(q)) {
    actions.push({ kind: "lighting", value: "Día cálido" });
    describedActions.push("iluminación → Día cálido");
  }

  // --- Room selection (interior dollhouse view only) — a deliberate verb
  // gate ("muéstrame"/"selecciona"/"resalta"/"show me"/"go to"/...) before
  // resolving the room reference, so a plain material command that happens
  // to mention a room name (e.g. "cambia el mesón de la cocina a roble",
  // already fully handled by the cabinetry match above) never double-fires
  // this as well. See entity-resolution.ts for what this can't do yet
  // (per-room material changes) and why. ---
  const roomSelectVerb = /muestra|mu[eé]strame|mostrar|selecciona(r)?|resalta(r)?|abre|abrir|ll[eé]vame\s+a|show\s+me|go\s+to|^select\b|highlight|^open\b/i;
  if (roomSelectVerb.test(q)) {
    const room = resolveRoomReference(q);
    if (room) {
      actions.push({ kind: "select-room", room });
      describedActions.push(`selección → habitación ${room}`);
    }
  }

  // --- Cinematic view ---
  if (/piscina|pool|zonas? comunes?|common area/i.test(q)) {
    actions.push({ kind: "view", value: "pool" });
    describedActions.push("cámara → Zonas Comunes/Piscina");
  } else if (/fachada|facade\b/i.test(q)) {
    actions.push({ kind: "view", value: "facade" });
    describedActions.push("cámara → Vista Fachada/Exterior");
  } else if (/dollhouse|apartamento|departamento|interior de la unidad/i.test(q)) {
    actions.push({ kind: "view", value: "interior" });
    describedActions.push("cámara → Apartamento Interior/Dollhouse");
  }

  // --- MEP layers ---
  const layerPatterns: [MepLayerName, RegExp][] = [
    ["electrical", /el[eé]ctric|electrical/i],
    ["hydro", /hidrosanitari|hydro|plumbing|fontaner/i],
    ["structure", /estructura(?!l de datos)|structural layer|structure layer/i],
  ];
  for (const [layer, pattern] of layerPatterns) {
    if (pattern.test(q)) {
      const enabled = detectEnabled(q, pattern);
      actions.push({ kind: "layer", layer, enabled });
      describedActions.push(`capa ${layer} → ${enabled ? "ON" : "OFF"}`);
    }
  }

  // --- X-Ray ---
  if (/rayos[\s-]?x|x-ray|xray/i.test(q)) {
    const enabled = detectEnabled(q, /rayos[\s-]?x|x-ray|xray/i);
    actions.push({ kind: "xray", enabled });
    describedActions.push(`X-Ray → ${enabled ? "ON" : "OFF"}`);
  }

  // --- Showroom mode ---
  if (/showroom|modo comercial|ambientaci[oó]n comercial/i.test(q)) {
    const enabled = detectEnabled(q, /showroom|modo comercial|ambientaci[oó]n comercial/i);
    actions.push({ kind: "showroom", enabled });
    describedActions.push(`Showroom → ${enabled ? "ON" : "OFF"}`);
  }

  if (actions.length === 0) return null;
  return { actions, describedActions };
}
