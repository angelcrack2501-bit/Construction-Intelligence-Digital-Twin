/**
 * Agents (mission section 11) — deliberately NOT a separate class hierarchy
 * or parallel schema: an agent is just a WorldEntity whose `metadata.goal`
 * is set, moved by this file's pure `stepAgent` function each simulation
 * tick. Reusing WorldEntity means an agent is diffable, snapshot-able, and
 * renderable through the exact same code path as a building or a road — no
 * special-casing anywhere else in the engine. Types used here are the
 * mission's own generic list (worker/vehicle/robot/operator/responder/
 * visitor/drone_simulation) via `entity.type`, never a fixed enum this file
 * gates on.
 */
import type { WorldEntity, WorldPosition } from "./types";
import { weatherSpeedMultiplier, type Weather } from "./environment";

export interface AgentGoal {
  x: number;
  z: number;
}

export function getAgentGoal(entity: WorldEntity): AgentGoal | null {
  const goal = entity.metadata.goal as AgentGoal | undefined;
  if (!goal || typeof goal.x !== "number" || typeof goal.z !== "number") return null;
  return goal;
}

export interface AgentStepResult {
  entity: WorldEntity;
  distanceMoved: number;
  arrivedThisStep: boolean;
}

/**
 * Moves one agent entity toward its `metadata.goal` by at most
 * `speed * weatherSpeedMultiplier(weather) * dt` meters this step, snapping
 * exactly onto the goal (never overshooting) once within that distance.
 * An agent with no goal, or already `properties.state === "arrived"`,
 * doesn't move — returned unchanged with distanceMoved 0.
 */
export function stepAgent(entity: WorldEntity, dt: number, weather: Weather): AgentStepResult {
  const goal = getAgentGoal(entity);
  if (!goal || entity.properties.state === "arrived") {
    return { entity, distanceMoved: 0, arrivedThisStep: false };
  }

  const speed = typeof entity.properties.speed === "number" ? entity.properties.speed : 1;
  const dx = goal.x - entity.position.x;
  const dz = goal.z - entity.position.z;
  const distanceToGoal = Math.sqrt(dx * dx + dz * dz);
  const maxStep = speed * weatherSpeedMultiplier(weather) * dt;

  if (distanceToGoal <= maxStep || distanceToGoal === 0) {
    const arrivedPosition: WorldPosition = { x: goal.x, y: entity.position.y, z: goal.z };
    return {
      entity: { ...entity, position: arrivedPosition, properties: { ...entity.properties, state: "arrived" } },
      distanceMoved: distanceToGoal,
      arrivedThisStep: true,
    };
  }

  const ratio = maxStep / distanceToGoal;
  const newPosition: WorldPosition = { x: entity.position.x + dx * ratio, y: entity.position.y, z: entity.position.z + dz * ratio };
  return {
    entity: { ...entity, position: newPosition, properties: { ...entity.properties, state: "moving" } },
    distanceMoved: maxStep,
    arrivedThisStep: false,
  };
}
