/**
 * Green Hydrogen Plant domain plugin (AXON/UDES pedagogical demo) — a real
 * simulation domain built entirely on the existing generic World Core: no
 * new engine, no new persistence, no new UI framework. It adds exactly two
 * things the World Core didn't have yet, both generic seams already present
 * in simulation.ts/metrics.ts (see the "Fase 33" changes there): a
 * `ProcessStepFn` (property-driven entities that don't move, unlike an
 * agent walking toward a goal) and extra fields on `MetricComputationContext`
 * (finalState/steps) so a metric can read a final property value or find
 * the step where one first crossed a threshold.
 *
 * HONESTY ABOUT THE PHYSICS: this is a deliberately simplified, pedagogical
 * model — a linear pressure-accumulation approximation
 * (`PRESSURE_GAIN_PER_KG_STEP`), not a certified process-safety simulator
 * solving real thermodynamics/compressible-flow equations. Every number is
 * chosen so the failure narrative (nominal stability -> overpressure ->
 * relief valve response -> emergency interlock -> recovery) is observable
 * and internally consistent within a short demo run, not to represent real
 * industrial time constants. This is stated here and surfaced in the UI
 * copy — never presented as more precise than it is.
 *
 * SAFETY NARRATIVE (the actual teaching point): the electrolyzer's `fault`
 * property is the ONLY thing an operator (or Scenario B's worldChanges)
 * sets directly — every other transition (relief valve opening, tank status
 * escalating, the electrolyzer's own emergency shutdown) is a CONSEQUENCE
 * computed by `hydrogenProcessStep` from real accumulated state, never
 * scripted on a timeline. That is what makes this a simulation and not an
 * animation with a fixed script.
 */
import type { WorldEntity, WorldState } from "../types";
import type { ProcessStepContext, ProcessStepFn, ProcessStepResult } from "../simulation";
import type { SimulationEvent } from "../events";
import type { MetricComputationContext, MetricDefinition } from "../metrics";
import type { AnalysisStatement } from "../llm-provider";

export const H2_ENTITY_TYPES = {
  TANK: "h2_storage_tank",
  ELECTROLYZER: "pem_electrolyzer",
  COMPRESSOR: "compressor",
  RELIEF_VALVE: "pressure_relief_valve",
  FUEL_CELL: "fuel_cell",
} as const;

export const H2_IDS = {
  TANK: "tank-1",
  ELECTROLYZER: "electrolyzer-1",
  COMPRESSOR: "compressor-1",
  RELIEF_VALVE: "relief-valve-1",
  FUEL_CELL: "fuel-cell-1",
} as const;

export const HYDROGEN_DOMAIN = "hydrogen-plant";
export const HYDROGEN_WORLD_NAME = "Planta Piloto de Hidrógeno Verde — AXON UDES";

// Pedagogically-tuned constants — see module header. Units are "kg per
// simulation step" and "bar", not per-hour rates, specifically to avoid a
// false precision a real engineering unit conversion would imply.
const NOMINAL_OUTPUT_KG_STEP = 5;
const FAULT_OUTPUT_KG_STEP = 40;
const FUEL_CELL_CONSUMPTION_KG_STEP = 4;
const RELIEF_VALVE_CAPACITY_KG_STEP = 25;
const PRESSURE_GAIN_PER_KG_STEP = 0.15; // bar of tank pressure per net kg accumulated this step
const RELIEF_VALVE_HYSTERESIS_BAR = 15; // closes only once pressure drops this far below its set point — prevents chatter right at the boundary
const WARNING_THRESHOLD_BAR = 250;
const ELECTROLYZER_NOMINAL_TEMP_C = 45;
const ELECTROLYZER_MAX_TEMP_C = 90;
const ELECTROLYZER_HEATING_RATE_C_STEP = 2.2; // toward MAX while overproducing (fault)
const ELECTROLYZER_COOLING_RATE_C_STEP = 1.5; // toward NOMINAL once isolated/shut down

/** Moves `current` toward `target` by at most `rate` per step — the same simple, pedagogically-tuned linear approach as the pressure model (module header), applied to temperature instead. Real electrolyzer thermal dynamics are a much richer heat-balance equation; this only needs to be directionally correct and observable within a short demo run. */
function stepToward(current: number, target: number, rate: number): number {
  if (current < target) return Math.min(target, current + rate);
  if (current > target) return Math.max(target, current - rate);
  return current;
}

export function buildHydrogenPlantState(): WorldState {
  const entities: WorldEntity[] = [
    {
      id: H2_IDS.ELECTROLYZER,
      type: H2_ENTITY_TYPES.ELECTROLYZER,
      name: "Electrolizador PEM",
      position: { x: -14, y: 0, z: 0 },
      dimensions: { width: 3, height: 4, depth: 3 },
      properties: { output_flow_kg_step: NOMINAL_OUTPUT_KG_STEP, temperature_c: 45, fault: false, status: "nominal" },
      relations: [{ type: "routesTo", targetId: H2_IDS.COMPRESSOR }],
      metadata: {},
    },
    {
      id: H2_IDS.COMPRESSOR,
      type: H2_ENTITY_TYPES.COMPRESSOR,
      name: "Compresor",
      position: { x: -6, y: 0, z: 0 },
      dimensions: { width: 2, height: 2.5, depth: 2 },
      properties: { stage_ratio: 1.2, flow_kg_step: NOMINAL_OUTPUT_KG_STEP, status: "idle" },
      relations: [{ type: "routesTo", targetId: H2_IDS.TANK }],
      metadata: {},
    },
    {
      id: H2_IDS.TANK,
      type: H2_ENTITY_TYPES.TANK,
      name: "Tanque de Almacenamiento H2",
      position: { x: 4, y: 0, z: 0 },
      dimensions: { width: 4, height: 9, depth: 4 },
      properties: { pressure_bar: 180, capacity_bar: 350, volume_m3: 50, temperature_c: 25, status: "nominal" },
      relations: [
        { type: "dependsOn", targetId: H2_IDS.RELIEF_VALVE },
        { type: "routesTo", targetId: H2_IDS.FUEL_CELL },
      ],
      metadata: {},
    },
    {
      id: H2_IDS.RELIEF_VALVE,
      type: H2_ENTITY_TYPES.RELIEF_VALVE,
      name: "Válvula de Alivio de Presión",
      // y=9.7 sits right at the shoulder of the tank once WorldSceneCanvas's
      // support-leg lift (LEG_HEIGHT) raises the tank's body — see that
      // file's `topY()`: tank top = LEG_HEIGHT(1.3) + height(9) = 10.3.
      position: { x: 4, y: 9.7, z: 2.5 },
      dimensions: { width: 0.8, height: 1.2, depth: 0.8 },
      properties: { set_point_bar: 300, is_open: false, flow_capacity_kg_step: RELIEF_VALVE_CAPACITY_KG_STEP, status: "nominal" },
      relations: [],
      metadata: {},
    },
    {
      id: H2_IDS.FUEL_CELL,
      type: H2_ENTITY_TYPES.FUEL_CELL,
      name: "Celda de Combustible",
      position: { x: 13, y: 0, z: 0 },
      dimensions: { width: 2.5, height: 2, depth: 2.5 },
      properties: { consumption_kg_step: FUEL_CELL_CONSUMPTION_KG_STEP, power_output_kw: 60, status: "nominal" },
      relations: [],
      metadata: {},
    },
  ];
  return { entities };
}

function findByType(entities: WorldEntity[], type: string): WorldEntity | undefined {
  return entities.find((e) => e.type === type);
}

function stepElectrolyzer(entity: WorldEntity, ctx: ProcessStepContext): ProcessStepResult {
  const tank = findByType(ctx.allEntities, H2_ENTITY_TYPES.TANK);
  const events: SimulationEvent[] = [];
  const wasShutDown = entity.properties.status === "emergency_shutdown";

  let status: string;
  let outputFlow: number;

  if (wasShutDown) {
    status = "emergency_shutdown";
    outputFlow = 0;
  } else if (tank?.properties.status === "critical") {
    status = "emergency_shutdown";
    outputFlow = 0;
    events.push({
      type: "entity_state_changed",
      step: ctx.step,
      time: ctx.time,
      entityId: entity.id,
      details: { status: "emergency_shutdown", reason: "tank_overpressure_interlock" },
    });
  } else if (entity.properties.fault === true) {
    status = "fault";
    outputFlow = FAULT_OUTPUT_KG_STEP;
  } else {
    status = "nominal";
    outputFlow = NOMINAL_OUTPUT_KG_STEP;
  }

  if (status !== entity.properties.status && status !== "emergency_shutdown") {
    events.push({ type: "entity_state_changed", step: ctx.step, time: ctx.time, entityId: entity.id, details: { from: entity.properties.status, to: status } });
  }

  // Real thermal consequence of the SAME state this function just decided —
  // never a second, independent fault flag: overproducing genuinely heats
  // the stack (target MAX while `fault`), isolating it lets it cool back
  // toward nominal (shutdown or plain nominal operation).
  const currentTemp = entity.properties.temperature_c as number;
  const temperature = Math.round(
    stepToward(currentTemp, status === "fault" ? ELECTROLYZER_MAX_TEMP_C : ELECTROLYZER_NOMINAL_TEMP_C, status === "fault" ? ELECTROLYZER_HEATING_RATE_C_STEP : ELECTROLYZER_COOLING_RATE_C_STEP) * 10
  ) / 10;

  return { entity: { ...entity, properties: { ...entity.properties, output_flow_kg_step: outputFlow, status, temperature_c: temperature } }, events };
}

function stepTank(entity: WorldEntity, ctx: ProcessStepContext): ProcessStepResult {
  const electrolyzer = findByType(ctx.allEntities, H2_ENTITY_TYPES.ELECTROLYZER);
  const fuelCell = findByType(ctx.allEntities, H2_ENTITY_TYPES.FUEL_CELL);
  const valve = findByType(ctx.allEntities, H2_ENTITY_TYPES.RELIEF_VALVE);

  const inflow = (electrolyzer?.properties.output_flow_kg_step as number) ?? 0;
  const consumption = (fuelCell?.properties.consumption_kg_step as number) ?? 0;
  const ventFlow = valve?.properties.is_open === true ? ((valve.properties.flow_capacity_kg_step as number) ?? 0) : 0;
  const netFlowKg = inflow - consumption - ventFlow;

  const currentPressure = entity.properties.pressure_bar as number;
  const nextPressure = Math.max(0, Math.round((currentPressure + netFlowKg * PRESSURE_GAIN_PER_KG_STEP) * 100) / 100);

  const capacity = entity.properties.capacity_bar as number;
  const setPoint = (valve?.properties.set_point_bar as number) ?? 300;
  let status: string;
  if (nextPressure >= capacity) status = "critical";
  else if (nextPressure >= setPoint) status = "venting";
  else if (nextPressure >= WARNING_THRESHOLD_BAR) status = "warning";
  else status = "nominal";

  const events: SimulationEvent[] = [];
  if (status !== entity.properties.status) {
    events.push({
      type: "entity_state_changed",
      step: ctx.step,
      time: ctx.time,
      entityId: entity.id,
      details: { from: entity.properties.status, to: status, pressure_bar: nextPressure },
    });
  }

  return { entity: { ...entity, properties: { ...entity.properties, pressure_bar: nextPressure, status } }, events };
}

function stepReliefValve(entity: WorldEntity, ctx: ProcessStepContext): ProcessStepResult {
  const tank = findByType(ctx.allEntities, H2_ENTITY_TYPES.TANK);
  const pressure = (tank?.properties.pressure_bar as number) ?? 0;
  const setPoint = entity.properties.set_point_bar as number;
  const wasOpen = entity.properties.is_open === true;
  const isOpen = wasOpen ? pressure > setPoint - RELIEF_VALVE_HYSTERESIS_BAR : pressure >= setPoint;

  const events: SimulationEvent[] = [];
  if (isOpen !== wasOpen) {
    events.push({ type: "entity_state_changed", step: ctx.step, time: ctx.time, entityId: entity.id, details: { is_open: isOpen } });
  }

  return { entity: { ...entity, properties: { ...entity.properties, is_open: isOpen, status: isOpen ? "venting" : "nominal" } }, events };
}

function stepCompressor(entity: WorldEntity, ctx: ProcessStepContext): ProcessStepResult {
  const electrolyzer = findByType(ctx.allEntities, H2_ENTITY_TYPES.ELECTROLYZER);
  const flow = (electrolyzer?.properties.output_flow_kg_step as number) ?? 0;
  const status = flow > NOMINAL_OUTPUT_KG_STEP * 1.5 ? "high_load" : flow > 0 ? "nominal" : "idle";
  return { entity: { ...entity, properties: { ...entity.properties, flow_kg_step: flow, status } } };
}

function stepFuelCell(entity: WorldEntity, ctx: ProcessStepContext): ProcessStepResult {
  const electrolyzer = findByType(ctx.allEntities, H2_ENTITY_TYPES.ELECTROLYZER);
  const isolated = electrolyzer?.properties.status === "emergency_shutdown";
  const consumption = isolated ? 0 : FUEL_CELL_CONSUMPTION_KG_STEP;
  return { entity: { ...entity, properties: { ...entity.properties, consumption_kg_step: consumption, status: isolated ? "isolated" : "nominal" } } };
}

/** The domain plugin's single entry point into the generic Simulation Engine (runSimulation's `processStep` parameter) — dispatches purely on `entity.type`, untouched entities (e.g. a terrain plane) pass through unchanged. */
export const hydrogenProcessStep: ProcessStepFn = (entity, ctx) => {
  switch (entity.type) {
    case H2_ENTITY_TYPES.ELECTROLYZER:
      return stepElectrolyzer(entity, ctx);
    case H2_ENTITY_TYPES.TANK:
      return stepTank(entity, ctx);
    case H2_ENTITY_TYPES.RELIEF_VALVE:
      return stepReliefValve(entity, ctx);
    case H2_ENTITY_TYPES.COMPRESSOR:
      return stepCompressor(entity, ctx);
    case H2_ENTITY_TYPES.FUEL_CELL:
      return stepFuelCell(entity, ctx);
    default:
      return { entity };
  }
};

function detailsOf(e: SimulationEvent): Record<string, unknown> {
  return e.details;
}

/** Real, extensible metrics per mission section 15 — computed from `ctx.finalState`/`ctx.steps`, which simulation.ts now populates for every run (see the Fase 33 MetricComputationContext extension), never from an assumption about what "should" have happened. */
export const HYDROGEN_METRICS: MetricDefinition[] = [
  {
    name: "maxTankPressure",
    unit: "bar",
    betterWhen: "lower", // a safety metric: a lower peak pressure is always the safer outcome, never an "improvement" to maximize
    compute: (ctx: MetricComputationContext) => {
      const pressures = (ctx.steps ?? []).map((s) => (s.propertySnapshot?.[H2_IDS.TANK]?.pressure_bar as number) ?? 0);
      return pressures.length > 0 ? Math.max(...pressures) : ((ctx.finalState?.entities.find((e) => e.id === H2_IDS.TANK)?.properties.pressure_bar as number) ?? 0);
    },
  },
  {
    name: "finalTankPressure",
    unit: "bar",
    betterWhen: "lower",
    compute: (ctx: MetricComputationContext) => (ctx.finalState?.entities.find((e) => e.id === H2_IDS.TANK)?.properties.pressure_bar as number) ?? 0,
  },
  {
    name: "maxElectrolyzerTemp",
    unit: "°C",
    betterWhen: "lower",
    compute: (ctx: MetricComputationContext) => {
      const temps = (ctx.steps ?? []).map((s) => (s.propertySnapshot?.[H2_IDS.ELECTROLYZER]?.temperature_c as number) ?? 0);
      return temps.length > 0 ? Math.max(...temps) : ((ctx.finalState?.entities.find((e) => e.id === H2_IDS.ELECTROLYZER)?.properties.temperature_c as number) ?? 0);
    },
  },
  {
    name: "reliefActivatedAtStep",
    // No `betterWhen`: -1 is a sentinel for "never triggered" (the actually
    // safe outcome), not a low number on a continuous scale — a "lower is
    // better" or "higher is better" label would misread that sentinel as
    // either the best or worst possible value. Left undirected on purpose;
    // ai-analysis.ts must never guess a direction for it.
    compute: (ctx: MetricComputationContext) => {
      const hit = (ctx.steps ?? []).find((s) => s.events.some((e) => e.entityId === H2_IDS.RELIEF_VALVE && e.type === "entity_state_changed" && detailsOf(e).is_open === true));
      return hit ? hit.step : -1;
    },
  },
  {
    name: "emergencyShutdownTriggered",
    betterWhen: "lower", // 0 (never had to trip) is unambiguously the safer outcome vs. 1
    compute: (ctx: MetricComputationContext) =>
      (ctx.steps ?? []).some((s) => s.events.some((e) => e.entityId === H2_IDS.ELECTROLYZER && e.type === "entity_state_changed" && detailsOf(e).status === "emergency_shutdown")) ? 1 : 0,
  },
];

export type PlantAlertLevel = "nominal" | "warning" | "venting" | "critical";

export interface OperatorAdvisory {
  level: PlantAlertLevel;
  headline: string;
  statements: AnalysisStatement[];
}

/**
 * The "Avatar de Operaciones" panel's real-time advisory — mission's own
 * explicit constraint for this panel: OBSERVED/UNKNOWN only, never
 * DERIVED/ASSUMED, so there is zero room for the panel to look like it is
 * inferring or guessing during a live pedagogical demo. Every OBSERVED
 * statement reads a real property off `state` (the CURRENTLY DISPLAYED
 * step during playback, supplied by the caller) — nothing here is a
 * canned message keyed to a step number. Re-running this against a
 * different point in the SAME real simulation trace produces different,
 * genuinely state-driven text.
 */
export function generateOperatorAdvisory(state: WorldState): OperatorAdvisory {
  const tank = state.entities.find((e) => e.id === H2_IDS.TANK);
  const electrolyzer = state.entities.find((e) => e.id === H2_IDS.ELECTROLYZER);
  const valve = state.entities.find((e) => e.id === H2_IDS.RELIEF_VALVE);
  const statements: AnalysisStatement[] = [];

  const pressure = (tank?.properties.pressure_bar as number) ?? null;
  const tankStatus = (tank?.properties.status as string) ?? "unknown";
  let level: PlantAlertLevel = "nominal";
  let headline = "Operación nominal — todos los parámetros dentro de rango.";

  if (pressure !== null) {
    if (tankStatus === "critical") {
      level = "critical";
      headline = "ALERTA CRÍTICA — Sobrepresión en el tanque de almacenamiento.";
      statements.push({ confidence: "OBSERVED", text: `Presión del tanque: ${pressure} bar — supera la capacidad de diseño (${tank!.properties.capacity_bar} bar).` });
    } else if (tankStatus === "venting") {
      level = "venting";
      headline = "Válvula de alivio activa — venteo en curso.";
      statements.push({ confidence: "OBSERVED", text: `Presión del tanque: ${pressure} bar — por encima del punto de ajuste de la válvula (${valve?.properties.set_point_bar} bar).` });
    } else if (tankStatus === "warning") {
      level = "warning";
      headline = "Presión por encima del umbral de advertencia — monitoreo recomendado.";
      statements.push({ confidence: "OBSERVED", text: `Presión del tanque: ${pressure} bar — por encima del umbral de advertencia (${WARNING_THRESHOLD_BAR} bar).` });
    } else {
      statements.push({ confidence: "OBSERVED", text: `Presión del tanque: ${pressure} bar — dentro del rango nominal (< ${WARNING_THRESHOLD_BAR} bar).` });
    }
  } else {
    statements.push({ confidence: "UNKNOWN", text: "No se encontró el tanque de almacenamiento en el estado actual del mundo." });
  }

  if (valve?.properties.is_open === true) {
    statements.push({ confidence: "OBSERVED", text: `Válvula de alivio: ABIERTA — venteando hasta ${valve.properties.flow_capacity_kg_step} kg/paso.` });
  }

  const electrolyzerStatus = electrolyzer?.properties.status as string | undefined;
  const electrolyzerTemp = electrolyzer?.properties.temperature_c as number | undefined;
  if (electrolyzerStatus === "emergency_shutdown") {
    statements.push({
      confidence: "OBSERVED",
      text: `Electrolizador PEM: PARADA DE EMERGENCIA activada por enclavamiento de sobrepresión — producción de H2 detenida. Temperatura de pila: ${electrolyzerTemp}°C (enfriando hacia ${ELECTROLYZER_NOMINAL_TEMP_C}°C).`,
    });
  } else if (electrolyzerStatus === "fault") {
    statements.push({
      confidence: "OBSERVED",
      text: `Electrolizador PEM: FALLA ACTIVA — produciendo ${electrolyzer!.properties.output_flow_kg_step} kg/paso de H2 (nominal: ${NOMINAL_OUTPUT_KG_STEP} kg/paso). Temperatura de pila: ${electrolyzerTemp}°C (subiendo hacia ${ELECTROLYZER_MAX_TEMP_C}°C).`,
    });
  }

  statements.push({
    confidence: "UNKNOWN",
    text: "Modelo simplificado con fines pedagógicos — no reproduce con precisión industrial los tiempos ni las magnitudes de una falla real de sobrepresión.",
  });

  return { level, headline, statements };
}

export type TechnicalTopic = "interlock" | "relief_valve" | "protocol" | "electrolyzer";

export interface TechnicalExplanation {
  title: string;
  /** Conceptual/reference content (what a device or protocol IS, in general) — deliberately NOT tagged OBSERVED/UNKNOWN like generateOperatorAdvisory's statements, since it isn't a simulation readout. Kept in its own clearly-labeled section in the UI so a general explanation is never confused with a live observation. */
  concept: string;
  /** The one part of the answer that DOES read the current real state — grounded the same way generateOperatorAdvisory's statements are. */
  currentState: string;
}

/**
 * "Profesor / Asistente Técnico" quick-question answers (mission's
 * interactive tutor panel). Each answer has two honestly-separated parts:
 * `concept` (general engineering knowledge, static reference text) and
 * `currentState` (a real reading off the state passed in) — never blended
 * into one paragraph that could pass off a canned explanation as a live
 * observation.
 */
export function getTechnicalExplanation(topic: TechnicalTopic, state: WorldState): TechnicalExplanation {
  const tank = state.entities.find((e) => e.id === H2_IDS.TANK);
  const electrolyzer = state.entities.find((e) => e.id === H2_IDS.ELECTROLYZER);
  const valve = state.entities.find((e) => e.id === H2_IDS.RELIEF_VALVE);
  const pressure = tank?.properties.pressure_bar as number | undefined;
  const capacity = tank?.properties.capacity_bar as number | undefined;

  switch (topic) {
    case "interlock":
      return {
        title: "¿Qué es un enclavamiento de sobrepresión?",
        concept:
          "Un enclavamiento (interlock) es una protección automática que detiene un equipo cuando una variable de proceso cruza un límite de seguridad, sin esperar la acción de un operador. Es la última barrera antes de una falla estructural — por eso actúa incluso si la causa raíz (aquí, el electrolizador) sigue fallando.",
        currentState:
          electrolyzer?.properties.status === "emergency_shutdown"
            ? `En esta simulación, el enclavamiento YA se activó: detuvo la producción del electrolizador cuando el tanque alcanzó ${capacity} bar.`
            : "En esta simulación, el enclavamiento todavía no se ha activado — la presión no ha alcanzado la capacidad de diseño del tanque.",
      };
    case "relief_valve":
      return {
        title: "¿Para qué sirve la válvula de alivio?",
        concept:
          "Una válvula de alivio de presión se abre automáticamente al alcanzar su punto de ajuste para ventear exceso de gas y evitar que la presión siga subiendo — es una protección mecánica pasiva, independiente de cualquier sistema de control electrónico.",
        currentState: `Punto de ajuste: ${valve?.properties.set_point_bar} bar. Capacidad de venteo: ${valve?.properties.flow_capacity_kg_step} kg/paso. Estado actual: ${valve?.properties.is_open === true ? "ABIERTA" : "cerrada"}, presión del tanque: ${pressure ?? "—"} bar.`,
      };
    case "electrolyzer":
      return {
        title: "¿Por qué sube la temperatura del electrolizador?",
        concept:
          "Un electrolizador PEM que opera muy por encima de su caudal nominal disipa más energía como calor en la pila de celdas — una falla de sobreproducción típicamente se manifiesta primero como sobrecalentamiento, antes incluso de que la presión aguas abajo se vuelva crítica.",
        currentState: `Temperatura actual de la pila: ${electrolyzer?.properties.temperature_c}°C (nominal: ${ELECTROLYZER_NOMINAL_TEMP_C}°C, límite del modelo: ${ELECTROLYZER_MAX_TEMP_C}°C). Estado: ${electrolyzer?.properties.status}.`,
      };
    case "protocol":
      return {
        title: "¿Qué debo hacer ahora?",
        concept:
          "Protocolo general ante sobrepresión: 1) verificar que la válvula de alivio esté respondiendo, 2) aislar la fuente de sobreproducción (el electrolizador), 3) confirmar que el enclavamiento automático actuó, 4) NO reiniciar el equipo hasta investigar la causa raíz del caudal excesivo.",
        currentState: !pressure
          ? "Sin datos de presión disponibles."
          : pressure >= (capacity ?? Infinity)
            ? "Presión CRÍTICA — el enclavamiento debería estar activo. Verifica el estado del electrolizador en el panel de jerarquía."
            : pressure >= WARNING_THRESHOLD_BAR
              ? "Presión por encima del umbral de advertencia — aumenta la frecuencia de monitoreo y confirma que la válvula de alivio responde si sigue subiendo."
              : "Presión dentro de rango nominal — operación de rutina, sin acción requerida.",
      };
  }
}
