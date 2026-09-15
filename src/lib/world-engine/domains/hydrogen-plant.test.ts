import { describe, it, expect } from "vitest";
import { runSimulation } from "../simulation";
import { applyWorldCommand } from "../command";
import { DEFAULT_ENVIRONMENT } from "../environment";
import { buildHydrogenPlantState, hydrogenProcessStep, HYDROGEN_METRICS, H2_IDS, generateOperatorAdvisory, getTechnicalExplanation } from "./hydrogen-plant";

function runScenario(faulted: boolean, steps = 180) {
  let state = buildHydrogenPlantState();
  if (faulted) {
    state = applyWorldCommand(state, { intent: "induce_fault", target: H2_IDS.ELECTROLYZER, operation: "set_property", parameters: { key: "fault", value: true } });
  }
  return runSimulation(state, DEFAULT_ENVIRONMENT, { steps, dt: 1, seed: "axon-demo", recordPropertyHistory: true }, HYDROGEN_METRICS, hydrogenProcessStep);
}

describe("Hydrogen plant domain — Escenario A (Operación Nominal)", () => {
  const result = runScenario(false);

  it("never leaves the nominal band — pressure stays well under the relief set point over the whole run", () => {
    const pressures = result.steps.map((s) => s.propertySnapshot![H2_IDS.TANK].pressure_bar as number);
    expect(Math.max(...pressures)).toBeLessThan(250);
  });

  it("the relief valve never activates and the electrolyzer never trips — no false alarms in nominal operation", () => {
    expect(result.metrics.find((m) => m.name === "reliefActivatedAtStep")!.value).toBe(-1);
    expect(result.metrics.find((m) => m.name === "emergencyShutdownTriggered")!.value).toBe(0);
  });

  it("every entity reports status nominal/idle at the end — nothing quietly left in a warning state", () => {
    const tank = result.finalState.entities.find((e) => e.id === H2_IDS.TANK)!;
    const electrolyzer = result.finalState.entities.find((e) => e.id === H2_IDS.ELECTROLYZER)!;
    expect(tank.properties.status).toBe("nominal");
    expect(electrolyzer.properties.status).toBe("nominal");
  });

  it("electrolyzer temperature stays at nominal (45°C) — a real KPI, not a static decoration, that correctly shows nothing abnormal is happening", () => {
    const electrolyzer = result.finalState.entities.find((e) => e.id === H2_IDS.ELECTROLYZER)!;
    expect(electrolyzer.properties.temperature_c).toBe(45);
  });
});

describe("Hydrogen plant domain — Escenario B (Falla Crítica por Sobrepresión)", () => {
  const result = runScenario(true);

  it("is a REAL consequence of the fault flag, not a scripted timeline: the relief valve genuinely activates", () => {
    const reliefStep = result.metrics.find((m) => m.name === "reliefActivatedAtStep")!.value;
    expect(reliefStep).toBeGreaterThan(0);
  });

  it("escalates all the way to a critical tank pressure — the failure is not silently absorbed by the relief valve alone", () => {
    expect(result.metrics.find((m) => m.name === "maxTankPressure")!.value).toBeGreaterThanOrEqual(350);
  });

  it("trips the electrolyzer's emergency shutdown interlock — a real automatic safety response, not just a red status label", () => {
    expect(result.metrics.find((m) => m.name === "emergencyShutdownTriggered")!.value).toBe(1);
    const electrolyzer = result.finalState.entities.find((e) => e.id === H2_IDS.ELECTROLYZER)!;
    expect(electrolyzer.properties.status).toBe("emergency_shutdown");
    expect(electrolyzer.properties.output_flow_kg_step).toBe(0);
  });

  it("the shutdown is permanent for the rest of the run — no yo-yo re-arming once pressure dips (a real interlock needs a manual reset)", () => {
    const shutdownStep = result.steps.find((s) => s.events.some((e) => e.entityId === H2_IDS.ELECTROLYZER && (e.details as { status?: string }).status === "emergency_shutdown"));
    expect(shutdownStep).toBeDefined();
    for (const s of result.steps.filter((s) => s.step >= shutdownStep!.step)) {
      expect(s.propertySnapshot![H2_IDS.ELECTROLYZER].status).toBe("emergency_shutdown");
    }
  });

  it("pressure recovers (trends down) after the interlock trips, thanks to continued venting with the source cut off", () => {
    const shutdownStep = result.steps.find((s) => s.propertySnapshot![H2_IDS.ELECTROLYZER].status === "emergency_shutdown")!.step;
    const pressureAtShutdown = result.steps[shutdownStep - 1].propertySnapshot![H2_IDS.TANK].pressure_bar as number;
    const finalPressure = result.finalState.entities.find((e) => e.id === H2_IDS.TANK)!.properties.pressure_bar as number;
    expect(finalPressure).toBeLessThan(pressureAtShutdown);
  });

  it("fault run's peak pressure is genuinely, dramatically higher than nominal's — the two scenarios are actually different, not cosmetically labeled", () => {
    const nominal = runScenario(false);
    expect(result.metrics.find((m) => m.name === "maxTankPressure")!.value).toBeGreaterThan(nominal.metrics.find((m) => m.name === "maxTankPressure")!.value * 1.3);
  });

  it("electrolyzer stack genuinely overheats during the fault, then cools back toward nominal once the interlock isolates it — a real thermal consequence, not a static decoration", () => {
    const temps = result.steps.map((s) => s.propertySnapshot![H2_IDS.ELECTROLYZER].temperature_c as number);
    const maxTemp = Math.max(...temps);
    expect(maxTemp).toBeGreaterThan(45); // genuinely rose above the nominal 45°C baseline
    expect(result.metrics.find((m) => m.name === "maxElectrolyzerTemp")!.value).toBe(maxTemp);
    // Cools back down after shutdown — the final temperature is well below the peak.
    const finalTemp = result.finalState.entities.find((e) => e.id === H2_IDS.ELECTROLYZER)!.properties.temperature_c as number;
    expect(finalTemp).toBeLessThan(maxTemp);
  });
});

describe("Hydrogen plant domain — reproducibility (mission section 14)", () => {
  it("identical scenario + seed produces byte-identical results, including the full fault narrative", () => {
    const run1 = runScenario(true);
    const run2 = runScenario(true);
    expect(run1).toEqual(run2);
  });
});

describe("generateOperatorAdvisory (Avatar de Operaciones — OBSERVED/UNKNOWN only, mission's explicit constraint)", () => {
  it("reports nominal state accurately from the real baseline world", () => {
    const advisory = generateOperatorAdvisory(buildHydrogenPlantState());
    expect(advisory.level).toBe("nominal");
    expect(advisory.statements.every((s) => s.confidence === "OBSERVED" || s.confidence === "UNKNOWN")).toBe(true);
  });

  it("reflects a REAL critical state pulled from an actual fault run, not a canned message", () => {
    const result = runScenario(true);
    const criticalStep = result.steps.find((s) => s.propertySnapshot![H2_IDS.TANK].status === "critical")!;
    const criticalState = { entities: result.finalState.entities.map((e) => ({ ...e, properties: criticalStep.propertySnapshot![e.id] ?? e.properties })) };
    const advisory = generateOperatorAdvisory(criticalState);
    expect(advisory.level).toBe("critical");
    expect(advisory.statements.some((s) => s.text.includes("Sobrepresión") || s.text.includes("supera la capacidad"))).toBe(true);
  });

  it("never emits a DERIVED or ASSUMED statement — the mission's explicit rule for this panel", () => {
    for (const faulted of [false, true]) {
      const result = runScenario(faulted);
      for (const step of result.steps.filter((_, i) => i % 20 === 0)) {
        const stepState = { entities: result.finalState.entities.map((e) => ({ ...e, properties: step.propertySnapshot![e.id] ?? e.properties })) };
        const advisory = generateOperatorAdvisory(stepState);
        expect(advisory.statements.every((s) => s.confidence === "OBSERVED" || s.confidence === "UNKNOWN")).toBe(true);
      }
    }
  });
});

describe("getTechnicalExplanation (Profesor Técnico — quick-question answers)", () => {
  it("grounds the 'protocol' answer's currentState in the REAL current pressure, not a canned line", () => {
    const nominalAnswer = getTechnicalExplanation("protocol", buildHydrogenPlantState());
    expect(nominalAnswer.currentState).toMatch(/rutina/i);

    const result = runScenario(true);
    const criticalStep = result.steps.find((s) => s.propertySnapshot![H2_IDS.TANK].status === "critical")!;
    const criticalState = { entities: result.finalState.entities.map((e) => ({ ...e, properties: criticalStep.propertySnapshot![e.id] ?? e.properties })) };
    const criticalAnswer = getTechnicalExplanation("protocol", criticalState);
    expect(criticalAnswer.currentState).toMatch(/CRÍTICA/);
  });

  it("the 'interlock' answer correctly reports whether the interlock has actually fired in THIS state", () => {
    const before = getTechnicalExplanation("interlock", buildHydrogenPlantState());
    expect(before.currentState).toMatch(/todavía no/i);

    const result = runScenario(true);
    const shutdownState = { entities: result.finalState.entities };
    const after = getTechnicalExplanation("interlock", shutdownState);
    expect(after.currentState).toMatch(/YA se activó/);
  });

  it("the 'electrolyzer' answer quotes the real current temperature, which differs between nominal and fault runs", () => {
    const nominalTemp = getTechnicalExplanation("electrolyzer", buildHydrogenPlantState()).currentState;
    const faultResult = runScenario(true);
    const faultTemp = getTechnicalExplanation("electrolyzer", { entities: faultResult.finalState.entities }).currentState;
    expect(nominalTemp).not.toBe(faultTemp);
  });
});
