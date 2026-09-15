/**
 * AI Orchestrator — Fase 14. Connects the boundary this file already
 * defined (types below, unchanged) to a REAL implementation:
 * `DeterministicOrchestrator`. "Deterministic," not "LLM," because no
 * vision/LLM API is configured anywhere in this project (see the Sept 2026
 * audit) — the brief is explicit that a missing external dependency must
 * get "a real fallback, never a faked integration," and that is exactly
 * what this class is: the orchestrator boundary, for real, backed by the
 * same rule-based parsers this codebase has always used, instead of an
 * unimplemented interface waiting for a model that isn't there.
 *
 * THE ARCHITECTURE THE BRIEF REQUIRES, AS BUILT:
 *   user text
 *     -> parser (deterministic today; a real LLM would slot in here later,
 *        behind the same AIOrchestrator interface, never replacing it)
 *     -> structured intent (a parsed DesignSpecification/revision/SceneAction)
 *     -> validator (the parser's OWN "return null instead of guessing" rule,
 *        plus the domain functions' own guards — e.g. assignSurfaceMaterial
 *        throwing for a nonexistent component — not a separate redundant
 *        layer re-checking the same thing)
 *     -> tool call (ToolCall — logged, inspectable, never hidden)
 *     -> domain engine (versioning.ts / material-engine.ts / copilot.ts —
 *        the ONLY code that ever touches Prisma; the orchestrator itself
 *        never runs a query)
 *     -> result
 * No step here lets free text reach Prisma directly — every mutation goes
 * through an existing, already-tested domain function.
 */
import type { SceneAction } from "@/components/scene-presets";
import { askProject } from "./copilot";
import { getDesign, reviseDesign, createDesign } from "../design-engine/versioning";
import { parseApartmentIntent, parseApartmentRevision, parseMaterialAssignment } from "../design-engine/nl-parser";
import type { WorldCommand } from "./world-command";

/** One discrete action an orchestrator asked to run — deliberately close to the existing SceneAction/CopilotAnswer shapes so today's deterministic parser could, in principle, be wrapped to satisfy this interface without a rewrite. */
export interface ToolCall {
  tool: string;
  input: Record<string, unknown>;
}

export interface OrchestratorResult {
  answer: string;
  toolCalls: ToolCall[];
  sceneActions: SceneAction[];
  /** Did this come from the deterministic parser or a real model? Never hide this from the caller — the whole codebase's standing rule (see copilot.ts, scene-command-parser.ts) is to disclose when something is rule-based vs. AI-backed. */
  source: "deterministic" | "llm";
  /** Fase 31 — the same actions as toolCalls/sceneActions, restated as structured world-command.ts records (intent/target/operation/parameters/scope/version/result) for observability. Additive: nothing here executes anything, it only describes what the branch above already did. */
  worldCommands: WorldCommand[];
}

export interface OrchestratorInput {
  question: string;
  projectId: string;
  month: number;
  /** Present when the user is mid-conversation on a specific Design Studio design — routes to the design-revision tools instead of the twin copilot's scene/data tools. Absent means "start a new design" or "ask the twin copilot," decided by which parser actually matches. */
  designId?: string;
  context?: Record<string, unknown>;
}

/** What an orchestrator implementation satisfies — implemented today by DeterministicOrchestrator below; a real LLM-backed one would satisfy the exact same interface. */
export interface AIOrchestrator {
  handle(input: OrchestratorInput): Promise<OrchestratorResult>;
}

/**
 * The real, working implementation of AIOrchestrator. Routes to whichever
 * existing domain tool actually recognizes the input, in priority order:
 * design revision (if `designId` given) -> design creation -> twin copilot/
 * scene commands. Every branch either calls a real domain function
 * (createDesign/reviseDesign) or the existing askProject() — nothing here
 * fabricates a result.
 */
/** The entity a scene action targets, for WorldCommand.target — a room type or MEP layer name when the action names one, otherwise the whole scene. */
function sceneActionTarget(action: SceneAction): string {
  if (action.kind === "select-room") return action.room;
  if (action.kind === "layer") return action.layer;
  return "scene";
}

function sceneActionsToWorldCommands(projectId: string, actions: SceneAction[]): WorldCommand[] {
  return actions.map((action) => ({
    intent: `scene.${action.kind}`,
    target: `${projectId}:${sceneActionTarget(action)}`,
    operation: "update",
    parameters: { ...action },
    scope: "scene",
    result: "ok",
  }));
}

export class DeterministicOrchestrator implements AIOrchestrator {
  async handle(input: OrchestratorInput): Promise<OrchestratorResult> {
    if (input.designId) {
      const design = await getDesign(input.designId);
      if (!design) {
        return {
          answer: `No encontré el diseño ${input.designId}.`,
          toolCalls: [],
          sceneActions: [],
          source: "deterministic",
          worldCommands: [{ intent: "revise_design", target: input.designId, operation: "query", parameters: {}, scope: "design", result: "error" }],
        };
      }

      // Never a silent change on top of an APPROVED/REJECTED design (Fase
      // 15's explicit rule) — checked here, in the orchestrator itself, not
      // left to callers to remember, since this is precisely the boundary
      // meant to enforce it regardless of which UI calls in.
      if (design.status === "APPROVED" || design.status === "REJECTED") {
        return {
          answer: `Este diseño ya está ${design.status === "APPROVED" ? "aprobado" : "rechazado"} — no se puede revisar más. Empieza uno nuevo.`,
          toolCalls: [],
          sceneActions: [],
          source: "deterministic",
          worldCommands: [
            { intent: "revise_design", target: design.id, operation: "update", parameters: { status: design.status }, scope: "design", result: "error" },
          ],
        };
      }

      const revision = parseApartmentRevision(input.question, design.spec) ?? parseMaterialAssignment(input.question, design.spec);
      if (revision) {
        const updated = await reviseDesign(design.id, revision.spec, revision.changeSummary);
        return {
          answer: `Listo — versión ${updated.version} (${revision.changeSummary}).`,
          toolCalls: [{ tool: "revise_design", input: { designId: design.id, newVersionId: updated.id, changeSummary: revision.changeSummary } }],
          sceneActions: [],
          source: "deterministic",
          worldCommands: [
            {
              intent: "revise_design",
              target: updated.id,
              operation: "update",
              parameters: { changeSummary: revision.changeSummary, parentVersionId: design.id },
              scope: "design",
              version: updated.version,
              result: "ok",
            },
          ],
        };
      }
      return {
        answer: "No reconocí ese cambio de diseño. Prueba \"haz la sala más grande\" o \"el piso de la cocina a mármol\".",
        toolCalls: [],
        sceneActions: [],
        source: "deterministic",
        worldCommands: [{ intent: "revise_design", target: design.id, operation: "update", parameters: {}, scope: "design", result: "error" }],
      };
    }

    const newDesignSpec = parseApartmentIntent(input.question);
    if (newDesignSpec) {
      const design = await createDesign(input.projectId, newDesignSpec);
      return {
        answer: `Diseño creado: "${design.name}" — versión 1 (DRAFT).`,
        toolCalls: [{ tool: "create_design", input: { designId: design.id, projectId: input.projectId } }],
        sceneActions: [],
        source: "deterministic",
        worldCommands: [
          {
            intent: "create_design",
            target: design.id,
            operation: "create",
            parameters: { projectId: input.projectId, domain: design.spec.domain, type: design.spec.type },
            scope: "design",
            version: design.version,
            result: "ok",
          },
        ],
      };
    }

    // Falls through to the twin copilot — unchanged, still the deterministic
    // rule-based engine it always was (see copilot.ts's own header).
    const copilotAnswer = await askProject(input.projectId, input.question, input.month);
    const sceneActions = copilotAnswer.sceneActions ?? [];
    return {
      answer: copilotAnswer.answer,
      toolCalls: sceneActions.map((action) => ({ tool: `scene.${action.kind}`, input: { ...action } })),
      sceneActions,
      source: "deterministic",
      worldCommands: sceneActionsToWorldCommands(input.projectId, sceneActions),
    };
  }
}
