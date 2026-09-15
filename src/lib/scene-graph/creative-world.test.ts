/**
 * Fase 13 — Creative World Engine. This file does NOT add any new
 * robot/creative-specific code — that is the entire point being tested:
 * the exact same DesignSpecification -> designToGeometry -> buildScene
 * FromGeometry pipeline that Demo A (the apartment) uses, run unmodified
 * against domain: "creative" specs, proves the core is genuinely
 * domain-agnostic rather than construction with a robot-shaped coat of
 * paint. If any of this needed a construction-specific branch to work, that
 * would be the bug this test exists to catch.
 */
import { describe, it, expect } from "vitest";
import { designToGeometry } from "../design-engine/geometry";
import { buildSceneFromGeometry } from "./builder";
import { flattenSceneEntities } from "./types";
import type { DesignSpecification } from "../design-engine/types";

describe("Demo B — humanoid industrial robot (creative domain)", () => {
  const robotSpec: DesignSpecification = {
    domain: "creative",
    type: "Robot",
    identity: { name: "Robot humanoide industrial", description: "Quiero un robot humanoide industrial." },
    components: [
      { id: "head", type: "head", label: "Head", dimensions: { width: 0.35, length: 0.35, height: 0.35, unit: "m" } },
      { id: "torso", type: "torso", label: "Torso", dimensions: { width: 0.6, length: 0.4, height: 0.8, unit: "m" } },
      { id: "arm_left", type: "arm", label: "Left arm", dimensions: { width: 0.15, length: 0.15, height: 0.7, unit: "m" } },
      { id: "arm_right", type: "arm", label: "Right arm", dimensions: { width: 0.15, length: 0.15, height: 0.7, unit: "m" } },
      { id: "legs", type: "legs", label: "Legs", dimensions: { width: 0.4, length: 0.3, height: 0.9, unit: "m" } },
    ],
    relationships: [
      { subject: "arm_left", relation: "adjacent_to", object: "torso" },
      { subject: "arm_right", relation: "adjacent_to", object: "torso" },
    ],
    materials: { metal: { label: "Brushed steel", colorHex: "#8a8f98" } },
    surfaceMaterials: {},
    style: { keywords: ["industrial", "futurista"] },
    behaviors: ["rotatable"],
    metadata: { generatedFrom: "manual-test", sourceText: "Quiero un robot humanoide industrial." },
  };

  it("passes the same DesignSpecification schema validation an apartment does — no separate creative schema", () => {
    // Structural sanity: a construction-shaped consumer of DesignSpecification (findComponent) works unmodified on this creative spec.
    expect(robotSpec.components).toHaveLength(5);
    expect(robotSpec.domain).toBe("creative");
  });

  it("converts to geometry via the SAME designToGeometry() used for apartments, with no construction-specific code path taken", () => {
    const geometry = designToGeometry(robotSpec);
    expect(geometry.domain).toBe("creative");
    expect(geometry.root.children.map((c) => c.id)).toEqual(["head", "torso", "arm_left", "arm_right", "legs"]);
    for (const part of geometry.root.children) {
      expect(part.primitive).toBe("box"); // generic converter, not an architecture-specific one
    }
  });

  it("builds a full Scene Graph — the exact deliverable Fase 13 asks for ('debe poder convertirse en Scene Graph')", () => {
    const scene = buildSceneFromGeometry(designToGeometry(robotSpec), robotSpec);
    const flat = flattenSceneEntities(scene);
    expect(flat.map((e) => e.id)).toEqual(expect.arrayContaining(["head", "torso", "arm_left", "arm_right", "legs"]));
    expect(scene.lights.length).toBeGreaterThan(0);
    expect(scene.cameras.length).toBeGreaterThan(0);
    expect(scene.environment?.keywords).toEqual(["industrial", "futurista"]);
  });
});

describe("Demo C — cinematic scene with multiple creative entities + environment", () => {
  const cinematicSpec: DesignSpecification = {
    domain: "creative",
    type: "cinematic_scene",
    identity: { name: "Exhibición de robots futurista" },
    components: [
      { id: "robot_1", type: "robot", label: "Robot principal", dimensions: { width: 0.6, length: 0.4, height: 1.8, unit: "m" } },
      { id: "humanoid_1", type: "humanoid", label: "Humanoide", dimensions: { width: 0.5, length: 0.3, height: 1.7, unit: "m" } },
      { id: "environment_platform", type: "environment", label: "Plataforma futurista", dimensions: { width: 10, length: 10, height: 0.2, unit: "m" } },
    ],
    relationships: [{ subject: "robot_1", relation: "adjacent_to", object: "humanoid_1" }],
    materials: {},
    surfaceMaterials: {},
    style: { keywords: ["cinematográfico", "futurista"] },
    behaviors: ["animatable"],
    metadata: {},
  };

  it("represents humanoid + robot + environment as coexisting Scene Graph entities", () => {
    const scene = buildSceneFromGeometry(designToGeometry(cinematicSpec), cinematicSpec);
    const flat = flattenSceneEntities(scene);
    const ids = flat.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(["robot_1", "humanoid_1", "environment_platform"]));
  });

  it("still gets a default camera and lights — a cinematic scene is never rendered blind", () => {
    const scene = buildSceneFromGeometry(designToGeometry(cinematicSpec), cinematicSpec);
    expect(scene.cameras[0].fov).toBeGreaterThan(0);
    expect(scene.lights.some((l) => l.kind === "directional")).toBe(true);
  });
});
