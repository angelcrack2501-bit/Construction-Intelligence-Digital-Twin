/**
 * WorldCommand — the ONLY way anything (a human via NL, a future LLM, a
 * scenario replaying its own worldChangesJson) is allowed to change a
 * WorldState. Mission section 6's architecture is enforced here literally:
 *
 *   User Language -> (LLM | deterministic parser) -> WorldCommand
 *     -> validateWorldCommand() -> applyWorldCommand() -> World Engine
 *
 * Neither an LLM nor the NL parser ever touches WorldState directly — both
 * only ever produce a WorldCommand, which THIS file validates and applies by
 * delegating to world-model.ts's pure functions. That is what makes the
 * security requirement in mission section 29 ("todo comando pasa por schema
 * validation / authorization / domain validation / execution") true by
 * construction rather than by convention: there is no second code path that
 * could skip validateWorldCommand and still legally change a world.
 *
 * This is a distinct type from src/lib/twin/world-command.ts's WorldCommand
 * (Design Studio's create/update/generate/query envelope for a completely
 * different bounded context — designs and scene actions) even though both
 * follow the same intent/target/operation/parameters shape the mission asks
 * for everywhere: World Engine operations (move/resize/set_property/...) are
 * a different, finer-grained vocabulary than Design Studio's, and conflating
 * the two would either weaken one or overload the other.
 */
import type { WorldEntity, WorldPosition, WorldState } from "./types";
import { addEntity, addRelation, moveEntity, removeEntity, removeRelation, resizeEntity, setEntityProperty, translateEntity } from "./world-model";

export type WorldCommandOperation = "create_entity" | "remove_entity" | "move" | "translate" | "resize" | "set_property" | "add_relation" | "remove_relation";

export interface WorldCommand {
  /** What kind of change this is, e.g. "create_world_entity", "modify_world" — human/audit-facing; operation is what execution actually switches on. */
  intent: string;
  /** The entity this command acts on (its id) — for create_entity, must equal parameters.entity.id. */
  target: string;
  operation: WorldCommandOperation;
  parameters: Record<string, unknown>;
}

export interface WorldCommandValidationError {
  field: string;
  message: string;
}

export interface WorldCommandValidationResult {
  valid: boolean;
  errors: WorldCommandValidationError[];
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

/**
 * Schema + domain validation (mission section 29's two middle steps) in one
 * pass: checks the command's own shape AND that it makes sense against the
 * actual current world state (target exists, relation targets exist, no
 * duplicate ids). Never throws — returns a structured result so a caller
 * (the NL parser, a future LLM path, a test) can report every problem at
 * once instead of stopping at the first one.
 */
export function validateWorldCommand(command: WorldCommand, state: WorldState): WorldCommandValidationResult {
  const errors: WorldCommandValidationError[] = [];
  const push = (field: string, message: string) => errors.push({ field, message });

  if (!command.target || typeof command.target !== "string") push("target", "target is required and must be a string entity id.");
  const targetExists = state.entities.some((e) => e.id === command.target);

  switch (command.operation) {
    case "create_entity": {
      const entity = command.parameters.entity as WorldEntity | undefined;
      if (!entity || typeof entity !== "object") {
        push("parameters.entity", "create_entity requires parameters.entity (a full WorldEntity).");
        break;
      }
      if (!entity.id) push("parameters.entity.id", "entity.id is required.");
      if (entity.id && entity.id !== command.target) push("target", `target ("${command.target}") must equal parameters.entity.id ("${entity.id}") for create_entity.`);
      if (entity.id && state.entities.some((e) => e.id === entity.id)) push("parameters.entity.id", `An entity with id "${entity.id}" already exists.`);
      if (!entity.type) push("parameters.entity.type", "entity.type is required.");
      if (!entity.name) push("parameters.entity.name", "entity.name is required.");
      if (!entity.position || !isFiniteNumber(entity.position.x) || !isFiniteNumber(entity.position.y) || !isFiniteNumber(entity.position.z)) {
        push("parameters.entity.position", "entity.position must have finite numeric x/y/z.");
      }
      break;
    }
    case "remove_entity": {
      if (!targetExists) push("target", `No entity with id "${command.target}" exists.`);
      break;
    }
    case "move":
    case "translate": {
      if (!targetExists) push("target", `No entity with id "${command.target}" exists.`);
      const { x, y, z } = command.parameters as Partial<WorldPosition>;
      const provided = [x, y, z].filter((v) => v !== undefined);
      if (provided.length === 0) push("parameters", `${command.operation} requires at least one of x/y/z.`);
      for (const [key, value] of [["x", x], ["y", y], ["z", z]] as const) {
        if (value !== undefined && !isFiniteNumber(value)) push(`parameters.${key}`, `${key} must be a finite number.`);
      }
      break;
    }
    case "resize": {
      if (!targetExists) push("target", `No entity with id "${command.target}" exists.`);
      const { width, height, depth } = command.parameters as { width?: unknown; height?: unknown; depth?: unknown };
      for (const [key, value] of [["width", width], ["height", height], ["depth", depth]] as const) {
        if (!isFiniteNumber(value)) push(`parameters.${key}`, `${key} must be a finite number.`);
      }
      break;
    }
    case "set_property": {
      if (!targetExists) push("target", `No entity with id "${command.target}" exists.`);
      const { key, value } = command.parameters as { key?: unknown; value?: unknown };
      if (typeof key !== "string" || key.length === 0) push("parameters.key", "key must be a non-empty string.");
      if (!["string", "number", "boolean"].includes(typeof value)) push("parameters.value", "value must be a string, number, or boolean.");
      break;
    }
    case "add_relation":
    case "remove_relation": {
      if (!targetExists) push("target", `No entity with id "${command.target}" exists.`);
      const { type, targetId } = command.parameters as { type?: unknown; targetId?: unknown };
      if (typeof type !== "string" || type.length === 0) push("parameters.type", "type is required.");
      if (typeof targetId !== "string" || targetId.length === 0) push("parameters.targetId", "targetId is required.");
      else if (!state.entities.some((e) => e.id === targetId)) push("parameters.targetId", `No entity with id "${targetId}" exists.`);
      break;
    }
    default:
      push("operation", `Unknown operation "${command.operation as string}".`);
  }

  return { valid: errors.length === 0, errors };
}

/** Applies an already-validated command. Throws if validation would have failed — callers that skip validateWorldCommand still can't silently corrupt state, they just get a thrown error instead of a structured report. */
export function applyWorldCommand(state: WorldState, command: WorldCommand): WorldState {
  const validation = validateWorldCommand(command, state);
  if (!validation.valid) {
    throw new Error(`Invalid WorldCommand (${command.operation} on "${command.target}"): ${validation.errors.map((e) => `${e.field}: ${e.message}`).join("; ")}`);
  }

  switch (command.operation) {
    case "create_entity":
      return addEntity(state, command.parameters.entity as WorldEntity);
    case "remove_entity":
      return removeEntity(state, command.target);
    case "move": {
      const { x, y, z } = command.parameters as Partial<WorldPosition>;
      const current = state.entities.find((e) => e.id === command.target)!.position;
      return moveEntity(state, command.target, { x: x ?? current.x, y: y ?? current.y, z: z ?? current.z });
    }
    case "translate":
      return translateEntity(state, command.target, command.parameters as Partial<WorldPosition>);
    case "resize":
      return resizeEntity(state, command.target, command.parameters as { width: number; height: number; depth: number });
    case "set_property": {
      const { key, value } = command.parameters as { key: string; value: string | number | boolean };
      return setEntityProperty(state, command.target, key, value);
    }
    case "add_relation":
      return addRelation(state, command.target, command.parameters as { type: WorldEntity["relations"][number]["type"]; targetId: string });
    case "remove_relation":
      return removeRelation(state, command.target, command.parameters as { type: WorldEntity["relations"][number]["type"]; targetId: string });
  }
}

/** Applies a sequence of commands in order, threading state through each — what replaying a scenario's worldChangesJson on top of its baseline actually does. */
export function applyWorldCommands(state: WorldState, commands: WorldCommand[]): WorldState {
  return commands.reduce((acc, command) => applyWorldCommand(acc, command), state);
}
