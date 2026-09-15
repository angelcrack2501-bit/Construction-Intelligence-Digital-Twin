/**
 * World Orchestrator — mission section 6's architecture made real:
 *
 *   User Language -> (LLM if available, else the deterministic parser)
 *     -> WorldCommand -> validateWorldCommand -> World Engine -> result
 *
 * Mirrors src/lib/twin/ai-orchestrator.ts's DeterministicOrchestrator
 * exactly on purpose (same `source: "deterministic" | "llm"` disclosure,
 * same "check the real provider, don't hardcode the answer" shape) — this
 * is the World Studio's version of that same boundary, not a competing
 * design. Scope, deliberately: this file handles the chat-driven intents
 * (describe the world, move/create a variant, explain a comparison already
 * computed). Creating/running/comparing SCENARIOS is exposed as explicit UI
 * actions (world-studio/actions.ts) rather than guessed from ambiguous NL
 * ("ejecuta el escenario" when three exist) — see this file's own
 * `run_scenario`/`compare_scenarios` branches, which point the user at
 * those actions honestly instead of picking one arbitrarily.
 */
import { getLLMProvider } from "./llm-provider";
import { parseWorldIntent } from "./nl-command-parser";
import { getLatestSnapshot, appendSnapshot } from "./persistence";
import { applyWorldCommand } from "./command";
import type { WorldSnapshotRecord } from "./types";
import type { DeterministicAnalysisResult } from "./ai-analysis";

export interface WorldOrchestratorResult {
  answer: string;
  source: "deterministic" | "llm";
  newSnapshot?: WorldSnapshotRecord;
}

/** `lastAnalysis` lets "¿cuál fue la diferencia principal?" answer from a comparison the UI already ran, rather than the orchestrator re-deriving or guessing which two scenarios the user means. */
export async function handleWorldMessage(worldId: string, text: string, lastAnalysis?: DeterministicAnalysisResult): Promise<WorldOrchestratorResult> {
  const latest = await getLatestSnapshot(worldId);
  if (!latest) return { answer: `No encontré ningún estado para el mundo "${worldId}".`, source: "deterministic" };

  const llm = getLLMProvider();
  const llmAvailable = await llm.isAvailable();
  if (llmAvailable) {
    const structured = await llm.generateStructuredCommand(text, latest.state);
    if (structured.command) {
      const nextState = applyWorldCommand(latest.state, structured.command);
      const newSnapshot = await appendSnapshot(worldId, latest.id, nextState, structured.notes || structured.command.intent);
      return { answer: `Listo — ${structured.notes}`, source: "llm", newSnapshot };
    }
    // An available LLM that didn't produce a command still isn't the
    // deterministic path — but since no real provider exists yet (see
    // llm-provider.ts), this branch is currently unreachable in practice,
    // not a silently-broken fallback.
  }

  const intent = parseWorldIntent(text, latest.state);

  switch (intent.kind) {
    case "describe_world": {
      if (latest.state.entities.length === 0) return { answer: "Este mundo todavía no tiene entidades.", source: "deterministic" };
      const lines = latest.state.entities.map((e) => `- ${e.name} (${e.type}, id: ${e.id}) en (${e.position.x}, ${e.position.y}, ${e.position.z})`);
      return { answer: `Este mundo contiene ${latest.state.entities.length} entidad(es):\n${lines.join("\n")}`, source: "deterministic" };
    }
    case "move_entity": {
      const nextState = applyWorldCommand(latest.state, intent.command);
      const newSnapshot = await appendSnapshot(worldId, latest.id, nextState, intent.changeSummary);
      return { answer: `Listo — versión ${newSnapshot.version} del mundo: ${intent.changeSummary}.`, source: "deterministic", newSnapshot };
    }
    case "create_scenario":
      return {
        answer: `Reconocí la intención de crear el escenario "${intent.name}" (entorno: ${JSON.stringify(intent.environment)}) — usa el panel de Escenarios para confirmarlo con los parámetros de simulación.`,
        source: "deterministic",
      };
    case "run_scenario":
      return { answer: "Para ejecutar un escenario específico, selecciónalo en el panel de Escenarios y pulsa \"Ejecutar\" — con varios escenarios posibles, prefiero no adivinar cuál.", source: "deterministic" };
    case "compare_scenarios":
      return { answer: "Para comparar, selecciona los dos escenarios (o dos runs) en el panel y pulsa \"Comparar\" — así la comparación usa exactamente los resultados que quieres, no una suposición.", source: "deterministic" };
    case "explain_results": {
      if (!lastAnalysis) return { answer: "Todavía no hay una comparación ejecutada para explicar — corre y compara dos escenarios primero.", source: "deterministic" };
      return { answer: `${lastAnalysis.summary}\n\n${lastAnalysis.statements.map((s) => `[${s.confidence}] ${s.text}`).join("\n")}`, source: "deterministic" };
    }
    case "unrecognized":
      return {
        answer:
          "No reconocí ese comando. Prueba: \"¿qué elementos existen?\", \"mueve <entidad> N metros al norte/sur/este/oeste\", \"crea un escenario donde llueva\", o \"¿cuál fue la diferencia principal?\" después de comparar.",
        source: "deterministic",
      };
  }
}
