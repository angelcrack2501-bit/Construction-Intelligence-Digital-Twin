/**
 * Sensor Simulation (mission section 12) — abstract sensors that generate
 * simulated readings each step, explicitly NOT real-world people-detection
 * or targeting (mission's own stated boundary). `reading` is always a
 * number derived from real simulated state (agent proximity, environment
 * temperature/visibility) — never a hardcoded placeholder value. The only
 * randomness (a small confidence/reading jitter) comes from the seeded RNG
 * (rng.ts), so identical seeds reproduce identical reading sequences.
 */
import type { WorldEntity, WorldPosition } from "./types";
import type { WorldEnvironment } from "./environment";
import type { SeededRng } from "./rng";

export type SensorType = "camera" | "motion_sensor" | "temperature_sensor" | "distance_sensor" | "environment_sensor";

export interface SensorReading {
  sensorId: string;
  step: number;
  time: number;
  position: WorldPosition;
  reading: number;
  confidence: number;
}

function distance(a: WorldPosition, b: WorldPosition): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

function sensorType(sensor: WorldEntity): SensorType {
  const t = sensor.properties.sensorType;
  return typeof t === "string" && ["camera", "motion_sensor", "temperature_sensor", "distance_sensor", "environment_sensor"].includes(t) ? (t as SensorType) : "environment_sensor";
}

/** Generates one reading for one sensor at the current step, from the REAL current agent positions and environment — not a canned value. */
export function generateSensorReading(sensor: WorldEntity, agents: WorldEntity[], step: number, time: number, environment: WorldEnvironment, rng: SeededRng): SensorReading {
  const range = typeof sensor.properties.range === "number" ? sensor.properties.range : 15;
  const jitter = (rng.next() - 0.5) * 0.06; // deterministic-per-seed, small — never enough to invert a real reading
  const type = sensorType(sensor);

  switch (type) {
    case "motion_sensor":
    case "camera": {
      const nearby = agents.filter((a) => distance(a.position, sensor.position) <= range);
      return { sensorId: sensor.id, step, time, position: sensor.position, reading: nearby.length, confidence: clamp01(environment.visibility + jitter) };
    }
    case "distance_sensor": {
      const distances = agents.map((a) => distance(a.position, sensor.position));
      const nearest = distances.length > 0 ? Math.min(...distances) : range * 10;
      return { sensorId: sensor.id, step, time, position: sensor.position, reading: Math.round(nearest * 100) / 100, confidence: clamp01(environment.visibility + jitter) };
    }
    case "temperature_sensor":
      return { sensorId: sensor.id, step, time, position: sensor.position, reading: Math.round((environment.temperature + jitter) * 100) / 100, confidence: 0.95 };
    case "environment_sensor":
    default:
      return { sensorId: sensor.id, step, time, position: sensor.position, reading: Math.round(environment.visibility * 100) / 100, confidence: 1 };
  }
}
