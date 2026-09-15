/**
 * BlenderGeometryProvider — the REAL Design → Geometry → GLB bridge (P0 of
 * the Sept 2026 mandate). This is not a planned integration: Blender 5.2.1
 * LTS was confirmed actually installed and actually able to run headless
 * Python scripts and export glTF on this machine (verified by hand before
 * writing this file — `blender --background --python ...` producing a real,
 * loadable .glb). That verification is WHY this path was chosen over a
 * hand-rolled glTF binary writer (also a valid "Camino D" per the brief):
 * Blender's own exporter gives correct PBR materials, normals, and a
 * battle-tested binary layout for free, and doing this in Blender is
 * literally what "Blender debe convertirse en herramienta de producción"
 * asks for — the alternative would have been a second, parallel,
 * hand-maintained glTF writer duplicating what Blender already does
 * correctly.
 *
 * SECURITY: spawns Blender via `execFile` with an argv array (never a shell
 * string), so there is no command-injection surface regardless of what a
 * design's labels/ids contain. The Python side (scripts/blender-generate.py)
 * only ever reads structured JSON data, never evaluates text as code — see
 * that file's own header for the full argument. The JSON payload written to
 * disk is a temp file this process created itself from an already-Zod-
 * validated, already-APPROVED DesignSpecification; no raw user text reaches
 * either process.
 *
 * PORTABILITY, DISCLOSED: this provider's `isAvailable()` is a REAL check
 * (it actually runs `blender --version`), not a hardcoded true — a
 * deployment without Blender installed at `BLENDER_EXECUTABLE_PATH` (or the
 * default Windows install path this repo happened to find) correctly
 * reports the geometry-generation capability as unavailable rather than
 * crashing or pretending to work.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import type { GeometryProvider, GeometryGenerationResult } from "./geometry-provider";
import type { GeometrySpecification } from "./geometry";
import type { MaterialRef } from "./types";
import { resolveMaterialPreset } from "./material-engine";

const execFileAsync = promisify(execFile);

const DEFAULT_WINDOWS_PATH = "C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe";
// NOT __dirname-relative: under Next.js's bundler (webpack/Turbopack), server
// action modules are re-rooted into a synthetic module namespace (observed as
// "C:\ROOT\..." at runtime) where __dirname no longer corresponds to any real
// path on disk. process.cwd() is the actual project root in every runtime
// this adapter runs in — `next dev`/`next build`'s server process, and
// vitest's process — so it resolves correctly in both.
const GENERATOR_SCRIPT = path.resolve(process.cwd(), "scripts", "blender-generate.py");

function resolveBlenderExecutable(): string {
  return process.env.BLENDER_EXECUTABLE_PATH || DEFAULT_WINDOWS_PATH;
}

export class BlenderGeometryProvider implements GeometryProvider {
  readonly id = "blender";

  async isAvailable(): Promise<boolean> {
    try {
      await execFileAsync(resolveBlenderExecutable(), ["--version"], { timeout: 15000 });
      return true;
    } catch {
      return false;
    }
  }

  async generate(geometry: GeometrySpecification, materials: Record<string, MaterialRef>, outputPath: string): Promise<GeometryGenerationResult> {
    const executable = resolveBlenderExecutable();
    const tmpInput = path.join(os.tmpdir(), `geometry-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    // Real Material Pipeline (Fase 30): resolve each material's semantic
    // `kind` (marble/glass/metal/...) into physical PBR numbers HERE, in TS
    // — the single place that decides what a kind looks like (see
    // material-engine.ts's MATERIAL_KIND_PRESETS doc). The Python side never
    // sees "kind" at all, only plain numeric roughness/metallic/opacity/
    // transmission/ior fields it reads and applies — keeping the data-driven,
    // non-injectable contract intact (still just JSON in, no code).
    const enrichedMaterials = Object.fromEntries(
      Object.entries(materials).map(([key, material]) => [key, { ...material, ...resolveMaterialPreset(material) }])
    );
    await fs.writeFile(tmpInput, JSON.stringify({ geometry, materials: enrichedMaterials }), "utf8");

    try {
      const { stdout, stderr } = await execFileAsync(
        executable,
        ["--background", "--python", GENERATOR_SCRIPT, "--", tmpInput, outputPath],
        { timeout: 120000, maxBuffer: 10 * 1024 * 1024 }
      );

      const statusLine = stdout
        .split("\n")
        .map((l) => l.trim())
        .reverse()
        .find((l) => l.startsWith("{") && l.includes('"status"'));
      if (!statusLine) {
        throw new Error(`Blender ran but produced no recognizable status line.\nstdout:\n${stdout}\nstderr:\n${stderr}`);
      }
      const result = JSON.parse(statusLine) as { status: string; objectCount: number; objectIds: string[] };
      if (result.status !== "ok") throw new Error(`Blender generation reported non-ok status: ${statusLine}`);

      return { outputPath, objectCount: result.objectCount, objectIds: result.objectIds, generator: `blender-5.2` };
    } finally {
      await fs.unlink(tmpInput).catch(() => {});
    }
  }
}
