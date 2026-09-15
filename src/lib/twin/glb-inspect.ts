/**
 * Minimal, dependency-free glTF-Binary (.glb) container reader/writer.
 *
 * We only ever need two things from a GLB: read its JSON chunk (to inspect
 * node names) and rewrite that JSON chunk in place (to embed `extras` per
 * node) while leaving the binary buffer chunk byte-for-byte untouched. The
 * GLB container format (12-byte header + length-prefixed chunks) is a fixed,
 * documented binary layout — https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#glb-file-format-specification
 * — simple enough that pulling in a full glTF library (gltf-transform, etc.)
 * for this one narrow read/patch operation would be more dependency than the
 * problem warrants.
 */

const GLB_MAGIC = 0x46546c67; // "glTF"
const CHUNK_TYPE_JSON = 0x4e4f534a; // "JSON"

export interface GlbChunk {
  type: number;
  data: Buffer;
}

export interface ParsedGlb {
  version: number;
  json: Record<string, unknown>;
  /** Every chunk in file order, JSON included, so writeGlb can reassemble the file byte-for-byte except for the patched JSON chunk. */
  chunks: GlbChunk[];
  jsonChunkIndex: number;
}

export function parseGlb(buf: Buffer): ParsedGlb {
  if (buf.readUInt32LE(0) !== GLB_MAGIC) throw new Error("Not a valid .glb file (bad magic)");
  const version = buf.readUInt32LE(4);
  const totalLength = buf.readUInt32LE(8);
  if (totalLength !== buf.length) throw new Error(`GLB header length (${totalLength}) does not match file size (${buf.length})`);

  const chunks: GlbChunk[] = [];
  let offset = 12;
  let jsonChunkIndex = -1;
  let json: Record<string, unknown> | null = null;
  while (offset < buf.length) {
    const chunkLength = buf.readUInt32LE(offset);
    const chunkType = buf.readUInt32LE(offset + 4);
    const chunkData = buf.subarray(offset + 8, offset + 8 + chunkLength);
    if (chunkType === CHUNK_TYPE_JSON) {
      jsonChunkIndex = chunks.length;
      json = JSON.parse(chunkData.toString("utf8"));
    }
    chunks.push({ type: chunkType, data: chunkData });
    offset += 8 + chunkLength;
  }
  if (!json || jsonChunkIndex === -1) throw new Error("GLB file has no JSON chunk");
  return { version, json, chunks, jsonChunkIndex };
}

/** Re-serializes a ParsedGlb back into a .glb Buffer, substituting `newJson` for the original JSON chunk's contents. Every other chunk (the binary buffer, in practice) is copied through unchanged. */
export function writeGlb(parsed: ParsedGlb, newJson: unknown): Buffer {
  let jsonText = JSON.stringify(newJson);
  // glTF spec: the JSON chunk must be padded with trailing spaces (0x20) to a 4-byte boundary.
  while (jsonText.length % 4 !== 0) jsonText += " ";
  const jsonBuf = Buffer.from(jsonText, "utf8");

  const chunkBuffers: Buffer[] = [];
  for (let i = 0; i < parsed.chunks.length; i++) {
    const chunk = parsed.chunks[i];
    const data = i === parsed.jsonChunkIndex ? jsonBuf : chunk.data;
    const header = Buffer.alloc(8);
    header.writeUInt32LE(data.length, 0);
    header.writeUInt32LE(chunk.type, 4);
    chunkBuffers.push(header, data);
  }

  const body = Buffer.concat(chunkBuffers);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(GLB_MAGIC, 0);
  header.writeUInt32LE(parsed.version, 4);
  header.writeUInt32LE(12 + body.length, 8);
  return Buffer.concat([header, body]);
}

export interface GltfNodeLike {
  name?: string;
  mesh?: number;
  extras?: Record<string, unknown>;
  [key: string]: unknown;
}

/** Convenience: node names in file order, for quick inspection or for a regression test asserting every real GLB node is still covered by the domain classifier. */
export function readGlbNodeNames(buf: Buffer): string[] {
  const { json } = parseGlb(buf);
  const nodes = (json.nodes as GltfNodeLike[] | undefined) ?? [];
  return nodes.map((n) => n.name ?? "");
}
