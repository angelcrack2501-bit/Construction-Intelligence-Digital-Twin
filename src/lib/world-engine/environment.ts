/**
 * Environment (mission section 13) — a small, explicit set of ambient
 * values that deterministically affect a simulation's outcome. Kept
 * separate from WorldState (environment describes the SIMULATION's
 * conditions, not a thing that exists in the world) and from
 * SimulationConfig (steps/dt/seed describe HOW the engine runs, not what
 * the weather is) — three different concerns, three different types.
 */
export type Weather = "clear" | "rain" | "fog";

export interface WorldEnvironment {
  weather: Weather;
  /** 0 (no visibility) .. 1 (perfect) — reduces sensor confidence, never agent speed directly (that's `weather`'s job). */
  visibility: number;
  /** Celsius. Read back by temperature sensors; has no effect on movement in this deterministic engine. */
  temperature: number;
  /** 0..24, purely descriptive/sensor-facing today. */
  timeOfDay: number;
}

export const DEFAULT_ENVIRONMENT: WorldEnvironment = { weather: "clear", visibility: 1, temperature: 20, timeOfDay: 12 };

/** The ONE place weather affects simulation results — an agent's effective speed. Rain slows movement (wet ground); fog does not (fog degrades sensing, not locomotion, so it deliberately does not appear in this function — see sensors.ts). */
export function weatherSpeedMultiplier(weather: Weather): number {
  switch (weather) {
    case "rain":
      return 0.7;
    case "fog":
      return 0.9;
    case "clear":
      return 1.0;
  }
}
