/**
 * Simulation Event System (mission section 10) — every event a simulation
 * step can emit. Events are the raw, structured trace a metric or an AI
 * analysis reads back later; nothing here is prose, all fields are typed
 * data derived directly from a real state transition the engine performed.
 */
export type SimulationEventType =
  | "entity_entered_zone"
  | "entity_left_zone"
  | "entity_state_changed"
  | "collision"
  | "connection_lost"
  | "resource_changed"
  | "time_elapsed";

export interface SimulationEvent {
  type: SimulationEventType;
  step: number;
  time: number;
  entityId?: string;
  details: Record<string, unknown>;
}
