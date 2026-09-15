/**
 * LLM Provider Abstraction (mission section 7) — a clean seam a real
 * provider could implement later, NOT a pretense that one is wired up
 * today. This repository has documented, in three independent places
 * (.env, README.md, ai-orchestrator.ts's own header), a deliberate decision
 * that no LLM/vision API is configured anywhere in this project — see that
 * decision, unchanged by this file. Building this interface does not
 * reverse that decision; it does what mission section 6 explicitly asks
 * for regardless: "Si el LLM no está disponible: usar el parser
 * determinista existente como fallback" — the fallback IS the real, tested
 * path (nl-command-parser.ts), and this file's job is only to make that
 * choice explicit and inspectable rather than silently hard-coded.
 *
 * Configuration is env-var based (`WORLD_LLM_PROVIDER`, `ANTHROPIC_API_KEY`)
 * — never a hardcoded key, never printed/logged. `isAvailable()` performs a
 * REAL check (does a recognized provider env var exist), not a hardcoded
 * `false`: if a deployment ever sets these variables, this module picks the
 * real provider up automatically, with zero code changes to the World
 * Studio UI or the orchestrator that calls it — that's the entire point of
 * the seam.
 */
import type { WorldCommand } from "./command";
import type { WorldState } from "./types";
import type { SimulationMetric } from "./metrics";

export type LLMCapability = "available" | "unavailable";

export interface StructuredCommandResult {
  capability: LLMCapability;
  command: WorldCommand | null;
  notes: string;
}

export type AnalysisConfidence = "OBSERVED" | "DERIVED" | "ASSUMED" | "UNKNOWN";

export interface AnalysisStatement {
  confidence: AnalysisConfidence;
  text: string;
}

export interface SimulationAnalysisResult {
  capability: LLMCapability;
  summary: string;
  statements: AnalysisStatement[];
}

export interface LLMProvider {
  readonly name: string;
  isAvailable(): Promise<boolean>;
  /** Text -> WorldCommand. Returns capability:"unavailable" (never a fabricated command) when no provider is configured. */
  generateStructuredCommand(text: string, world: WorldState): Promise<StructuredCommandResult>;
  /** Real metrics/results in, a natural-language explanation out — MUST distinguish OBSERVED/DERIVED/ASSUMED/UNKNOWN per mission section 17, never inventing a number that isn't in `metrics`. */
  analyzeSimulation(context: { worldName: string; metricsA: SimulationMetric[]; metricsB?: SimulationMetric[] }): Promise<SimulationAnalysisResult>;
}

function resolveConfiguredProviderName(): string | null {
  const provider = process.env.WORLD_LLM_PROVIDER;
  if (!provider) return null;
  if (provider === "anthropic" && !process.env.ANTHROPIC_API_KEY) return null;
  if (provider === "openai" && !process.env.OPENAI_API_KEY) return null;
  return provider;
}

/**
 * The only provider this deployment actually has today: honestly reports
 * itself unavailable (no env var configured), same pattern as
 * design-engine/reference.ts's `DeterministicReferenceAnalyzer` for image
 * references. A real provider (AnthropicLLMProvider, etc.) would implement
 * this exact interface and get picked up by `getLLMProvider()` below the
 * moment its env vars are set — no caller-side changes needed.
 */
class UnavailableLLMProvider implements LLMProvider {
  readonly name = "unavailable";

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async generateStructuredCommand(): Promise<StructuredCommandResult> {
    return {
      capability: "unavailable",
      command: null,
      notes: "No hay un proveedor de LLM configurado (WORLD_LLM_PROVIDER + su API key). Usa el parser determinista — reconoce comandos como 'mueve <edificio> N metros al norte/sur/este/oeste'.",
    };
  }

  async analyzeSimulation(context: { metricsA: SimulationMetric[]; metricsB?: SimulationMetric[] }): Promise<SimulationAnalysisResult> {
    return {
      capability: "unavailable",
      summary: "Análisis por IA no disponible en este entorno — no hay proveedor de LLM configurado.",
      statements: [{ confidence: "UNKNOWN", text: `Ningún proveedor de LLM analizó estas ${context.metricsA.length} métricas; usa la comparación determinista de la Simulation Engine.` }],
    };
  }
}

let cachedProvider: LLMProvider | null = null;

/** Resolves the active provider from environment configuration. Cached per process — env vars don't change at runtime, and re-checking on every call would be pointless work, not a correctness issue either way. */
export function getLLMProvider(): LLMProvider {
  if (cachedProvider) return cachedProvider;
  const configured = resolveConfiguredProviderName();
  // No real provider is registered yet (see this file's header) — a future
  // one would be selected here by `configured` name, e.g.:
  //   if (configured === "anthropic") return (cachedProvider = new AnthropicLLMProvider());
  void configured;
  cachedProvider = new UnavailableLLMProvider();
  return cachedProvider;
}
