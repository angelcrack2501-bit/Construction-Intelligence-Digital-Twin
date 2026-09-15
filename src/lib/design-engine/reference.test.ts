import { describe, it, expect } from "vitest";
import { analyzeReference, applyReferenceAnalysis, getAvailableAnalyzers, DeterministicReferenceAnalyzer } from "./reference";
import type { DesignSpecification } from "./types";

describe("Reference-Driven Design", () => {
  it("reports its real, honest capability set — one deterministic text analyzer, nothing more", () => {
    const analyzers = getAvailableAnalyzers();
    expect(analyzers).toHaveLength(1);
    expect(analyzers[0].name).toBe("deterministic-text-keywords");
  });

  it("extracts real style keywords from a text reference", async () => {
    const analysis = await analyzeReference({ id: "ref1", kind: "text", description: "Quiero un estilo industrial, moderno, con tonos oscuros" });
    expect(analysis.capability).toBe("deterministic");
    expect(analysis.keywords).toEqual(expect.arrayContaining(["industrial", "moderno", "oscuro"]));
  });

  it("never fabricates analysis for an image reference — explicit unavailable status", async () => {
    const analysis = await analyzeReference({ id: "ref2", kind: "image", url: "https://example.com/robot.png" });
    expect(analysis.capability).toBe("unavailable");
    expect(analysis.keywords).toEqual([]);
    expect(analysis.notes).toMatch(/no.*analizada|no.*proveedor/i);
  });

  it("returns no keywords, not guessed ones, for a text reference with no recognized vocabulary", async () => {
    const analysis = await analyzeReference({ id: "ref3", kind: "text", description: "algo bonito y agradable" });
    expect(analysis.capability).toBe("deterministic");
    expect(analysis.keywords).toEqual([]);
  });

  it("DeterministicReferenceAnalyzer.supports() correctly gates by reference kind", () => {
    const analyzer = new DeterministicReferenceAnalyzer();
    expect(analyzer.supports({ id: "a", kind: "text" })).toBe(true);
    expect(analyzer.supports({ id: "b", kind: "image" })).toBe(false);
  });

  it("applyReferenceAnalysis merges keywords into style additively, without touching components or dimensions", async () => {
    const spec: DesignSpecification = {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Test" },
      dimensions: { width: 8, length: 15, unit: "m" },
      components: [{ id: "living_room", type: "room", label: "Sala", dimensions: { width: 4, length: 5, unit: "m" } }],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      style: { keywords: ["existente"] },
      behaviors: [],
      metadata: {},
    };
    const analysis = await analyzeReference({ id: "ref4", kind: "text", description: "estilo futurista" });
    const updated = applyReferenceAnalysis(spec, analysis, "https://example.com/ref.png");

    expect(updated.style?.keywords).toEqual(expect.arrayContaining(["existente", "futurista"]));
    expect(updated.style?.referenceImageUrl).toBe("https://example.com/ref.png");
    expect(updated.components).toEqual(spec.components);
    expect(updated.dimensions).toEqual(spec.dimensions);
  });

  it("applyReferenceAnalysis de-duplicates keywords instead of accumulating repeats", async () => {
    const spec: DesignSpecification = {
      domain: "architecture",
      type: "Apartment",
      identity: { name: "Test" },
      components: [],
      relationships: [],
      materials: {},
      surfaceMaterials: {},
      style: { keywords: ["industrial"] },
      behaviors: [],
      metadata: {},
    };
    const analysis = await analyzeReference({ id: "ref5", kind: "text", description: "quiero algo industrial" });
    const updated = applyReferenceAnalysis(spec, analysis);
    expect(updated.style?.keywords.filter((k) => k === "industrial")).toHaveLength(1);
  });
});
