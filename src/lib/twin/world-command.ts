/**
 * Natural-Language World Control (Fase 31) — a structured, uniform command
 * envelope layered on top of every action the orchestrator already executes
 * (design creation/revision, scene control). This does NOT replace ToolCall
 * (src/lib/twin/ai-orchestrator.ts) or SceneAction (scene-presets.ts) — both
 * keep working exactly as before, unchanged, since existing callers
 * (design-studio/actions.ts, the 3D viewer) read those directly. WorldCommand
 * is an additive, parallel record of the SAME actions in one consistent
 * shape (`intent`/`target`/`operation`/`parameters`/`scope`/`version`/
 * `result`), built for observability/audit — "what did this sentence
 * actually do to the world, structurally" — rather than for execution
 * itself. Every command here corresponds 1:1 to an action that already went
 * through a real domain function (createDesign/reviseDesign/scene-command-
 * parser); this module has no execution path of its own, so it can never
 * become a second, competing way to mutate anything.
 */

export type WorldCommandScope = "design" | "geometry" | "scene" | "twin";
export type WorldCommandOperation = "create" | "update" | "generate" | "query";
export type WorldCommandResultStatus = "ok" | "error" | "unavailable";

export interface WorldCommand {
  /** What kind of action this was — e.g. "create_design", "revise_design", "scene.floor", "scene.select-room". Mirrors ToolCall.tool / `scene.${SceneAction.kind}` so the two stay traceable to each other. */
  intent: string;
  /** The entity the command acted on — a designId, projectId, or room/entity reference. Never free text: always a resolved id. */
  target: string;
  operation: WorldCommandOperation;
  /** The resolved, structured arguments — same data as the corresponding ToolCall.input/SceneAction, never the raw user sentence. */
  parameters: Record<string, unknown>;
  scope: WorldCommandScope;
  /** The resulting version number, when the operation produced one (Design.version, AssetVersion.version) — absent for operations that don't version anything (most scene commands). */
  version?: number;
  result: WorldCommandResultStatus;
}
