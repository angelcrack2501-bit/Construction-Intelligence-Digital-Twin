import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { parseGlb, writeGlb } from "../twin/glb-inspect";
import { validateApartmentGlb } from "./blender-contract";

const GLB_PATH = path.resolve(__dirname, "../../../public/models/gemelo_digital_demo.glb");

function buildMinimalGlb(nodes: unknown[]): Buffer {
  const json = { asset: { version: "2.0" }, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes: nodes.map(() => ({})) };
  let jsonText = JSON.stringify(json);
  while (jsonText.length % 4 !== 0) jsonText += " ";
  const jsonBuf = Buffer.from(jsonText, "utf8");
  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);
  const bin = Buffer.alloc(4);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  const body = Buffer.concat([jsonHeader, jsonBuf, binHeader, bin]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([header, body]);
}

describe("validateApartmentGlb", () => {
  it("reports 0 duplicate IDs and 0 unclassified objects for a clean synthetic asset", () => {
    const buf = buildMinimalGlb([{ name: "A_Piso" }, { name: "A_Muro_Este" }, { name: "A_Sofa_Base" }]);
    const report = validateApartmentGlb(buf);
    expect(report.valid).toBe(true);
    expect(report.objectCount).toBe(3);
    expect(report.duplicateIds).toBe(0);
    expect(report.unclassifiedObjects).toBe(0);
    expect(report.summary).toMatch(/^Asset valid — 3 objects, 0 duplicate IDs, 0 unclassified objects, 0 invalid metadata\.$/);
  });

  it("flags a duplicate objectId as an error and marks the asset invalid", () => {
    // Two distinct Blender names that the classifier's slugify collapses to the same objectId (the exact class of bug scene-object.test.ts's slugify test guards against — this test proves the VALIDATOR catches it too if it ever regressed).
    const buf = buildMinimalGlb([{ name: "A_Mesa_Pata_1_1" }, { extras: { objectId: "apartment.A.mesa_pata_1_1" }, name: "A_Mesa_Pata_Duplicate" }]);
    const report = validateApartmentGlb(buf);
    expect(report.valid).toBe(false);
    expect(report.duplicateIds).toBe(1);
    expect(report.issues.some((i) => i.code === "duplicate_object_id")).toBe(true);
  });

  it("flags a node with no name at all as an error, not a silent skip", () => {
    const buf = buildMinimalGlb([{ name: "" }, { name: "A_Piso" }]);
    const report = validateApartmentGlb(buf);
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.code === "missing_object_id")).toBe(true);
  });

  it("flags baked extras with an invalid category as an error", () => {
    const buf = buildMinimalGlb([{ name: "A_Piso", extras: { objectId: "apartment.A.piso", category: "not-a-real-category", materialSlot: "floor", roomHint: null } }]);
    const report = validateApartmentGlb(buf);
    expect(report.valid).toBe(false);
    expect(report.issues.some((i) => i.code === "invalid_category")).toBe(true);
  });

  it("flags stale extras — baked metadata that no longer matches the current name's classification", () => {
    // Extras say this is a bathroom wall, but the CURRENT name classifies as living-room furniture — simulates a Blender rename after the last annotation pass.
    const buf = buildMinimalGlb([
      { name: "A_Sofa_Base", extras: { objectId: "apartment.A.bano_muro_viejo", category: "wall", materialSlot: "wall", roomHint: "BATHROOM" } },
    ]);
    const report = validateApartmentGlb(buf);
    expect(report.staleMetadata).toBe(1);
    expect(report.issues.some((i) => i.code === "stale_metadata")).toBe(true);
  });

  it("does not flag stale metadata for correctly up-to-date extras", () => {
    const buf = buildMinimalGlb([{ name: "A_Piso", extras: { objectId: "apartment.A.piso", category: "floor", materialSlot: "floor", roomHint: null } }]);
    const report = validateApartmentGlb(buf);
    expect(report.staleMetadata).toBe(0);
  });

  describe("against the real shipped asset", () => {
    const hasGlb = fs.existsSync(GLB_PATH);

    it.skipIf(!hasGlb)("validates cleanly — this is the actual Fase 7 contract check for the real Blender export", () => {
      const buf = fs.readFileSync(GLB_PATH);
      const report = validateApartmentGlb(buf);
      expect(report.valid).toBe(true);
      expect(report.duplicateIds).toBe(0);
      expect(report.objectCount).toBe(151);
      console.log(report.summary);
    });

    it.skipIf(!hasGlb)("round-trips through writeGlb without the validator regressing (defends the annotate script's own output)", () => {
      const buf = fs.readFileSync(GLB_PATH);
      const parsed = parseGlb(buf);
      const rewritten = writeGlb(parsed, parsed.json);
      const report = validateApartmentGlb(rewritten);
      expect(report.valid).toBe(true);
    });
  });
});
