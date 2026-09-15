import { describe, it, expect } from "vitest";
import { parseGlb, writeGlb, readGlbNodeNames } from "./glb-inspect";

/** Builds a minimal, spec-valid .glb buffer with one JSON chunk and one BIN chunk, for round-trip testing without depending on the real (large, binary) shipped asset. */
function buildMinimalGlb(json: unknown, binPayload: Buffer): Buffer {
  let jsonText = JSON.stringify(json);
  while (jsonText.length % 4 !== 0) jsonText += " ";
  const jsonBuf = Buffer.from(jsonText, "utf8");

  let bin = binPayload;
  if (bin.length % 4 !== 0) bin = Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))]);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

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

describe("glb-inspect round-trip", () => {
  const binPayload = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const sourceJson = {
    asset: { version: "2.0" },
    scenes: [{ nodes: [0, 1] }],
    nodes: [
      { name: "A_Piso", mesh: 0 },
      { name: "A_Muro_Este", mesh: 1 },
    ],
    meshes: [{}, {}],
  };

  it("parses node names from a well-formed .glb", () => {
    const buf = buildMinimalGlb(sourceJson, binPayload);
    expect(readGlbNodeNames(buf)).toEqual(["A_Piso", "A_Muro_Este"]);
  });

  it("rewrites the JSON chunk while leaving the BIN chunk byte-for-byte unchanged", () => {
    const buf = buildMinimalGlb(sourceJson, binPayload);
    const parsed = parseGlb(buf);

    const patchedJson = structuredClone(parsed.json) as typeof sourceJson;
    (patchedJson.nodes[0] as Record<string, unknown>).extras = { objectId: "apartment.A.piso" };
    (patchedJson.nodes[1] as Record<string, unknown>).extras = { objectId: "apartment.A.muro_este" };

    const rewritten = writeGlb(parsed, patchedJson);

    // The rewritten file must itself be a valid, self-consistent .glb (correct header length, parseable).
    const reparsed = parseGlb(rewritten);
    expect(reparsed.json).toEqual(patchedJson);

    // And the binary payload chunk must be untouched — extras must never corrupt actual geometry data.
    const binChunk = reparsed.chunks[reparsed.jsonChunkIndex === 0 ? 1 : 0];
    expect(Buffer.from(binChunk.data.subarray(0, binPayload.length))).toEqual(binPayload);
  });

  it("rejects a buffer with a bad magic number", () => {
    const bad = Buffer.from("not a glb file at all............");
    expect(() => parseGlb(bad)).toThrow(/magic/i);
  });
});
