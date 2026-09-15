/**
 * Geometry Abstraction — Fase 8. The seam between an approved
 * `DesignSpecification` and ANY renderer. `designToGeometry` produces a
 * `GeometrySpecification`: a plain tree of generic primitives (box, plane,
 * cylinder, sphere, group) with position/rotation/scale/parent — no
 * three.js, no React Three Fiber, no Blender types anywhere in this file.
 * A renderer adapter (R3F today; Blender or another engine later) walks
 * this tree and creates its own native objects from it; it never reads
 * `DesignSpecification` directly. That's the actual point of the
 * abstraction — swapping the renderer means writing a new adapter over
 * `GeometrySpecification`, not touching the design layer at all.
 *
 * Room positions are derived via preview-2d.ts's `layoutRooms` — the SAME
 * layout the 2D preview renders — so what a user approves in 2D is
 * geometrically identical to what would be built in 3D, not a
 * re-interpretation that could drift from it.
 */
import type { DesignComponent, DesignSpecification } from "./types";
import { layoutRooms } from "./preview-2d";
import { surfaceMaterialPath } from "./material-engine";

export type PrimitiveType = "box" | "plane" | "cylinder" | "sphere" | "group";

export interface GeometryTransform {
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
}

export interface GeometryNode {
  /** Ties back to the originating DesignComponent.id (or a synthetic id for a generated part like a wall) — the identity thread a future SceneObject (Fase 12) resolves back to a real Entity through. */
  id: string;
  label: string;
  primitive: PrimitiveType;
  transform: GeometryTransform;
  /** Meters, box/plane. */
  size?: { width: number; height: number; depth: number };
  /** Meters, cylinder/sphere. */
  radius?: number;
  materialRef?: string;
  children: GeometryNode[];
}

export interface GeometrySpecification {
  domain: string;
  type: string;
  root: GeometryNode;
}

const DEFAULT_WALL_HEIGHT = 2.4;
const WALL_THICKNESS = 0.1;

function group(id: string, label: string, children: GeometryNode[], position: [number, number, number] = [0, 0, 0]): GeometryNode {
  return { id, label, primitive: "group", transform: { position, rotation: [0, 0, 0], scale: [1, 1, 1] }, children };
}

function box(id: string, label: string, size: { width: number; height: number; depth: number }, position: [number, number, number], materialRef?: string): GeometryNode {
  return { id, label, primitive: "box", transform: { position, rotation: [0, 0, 0], scale: [1, 1, 1] }, size, materialRef, children: [] };
}

/** Resolves the semantic material key for a room's surface (Fase 9's surfaceMaterials map) falling back to the component's own legacy materialRef for "floor" — keeps pre-Fase-9 specs (which only ever set component.materialRef) rendering exactly as before. */
function resolveMaterialRef(spec: DesignSpecification, componentId: string, surface: "floor" | "wall", legacyFallback?: string): string | undefined {
  const key = spec.surfaceMaterials[surfaceMaterialPath(componentId, surface)];
  return key ?? legacyFallback;
}

/** Architecture converter: floor plane per room + a perimeter box per wall segment, positioned exactly where preview-2d.ts's layoutRooms already put that room. */
function convertArchitecture(spec: DesignSpecification): GeometryNode {
  const rooms = layoutRooms(spec);
  const roomNodes = rooms.map((r) => {
    const centerX = r.x + r.width / 2;
    const centerZ = r.y + r.length / 2;
    const floorMaterial = resolveMaterialRef(spec, r.component.id, "floor", r.component.materialRef);
    const wallMaterial = resolveMaterialRef(spec, r.component.id, "wall");
    const floor = box(`${r.component.id}.floor`, `${r.component.label} floor`, { width: r.width, height: 0.05, depth: r.length }, [centerX, 0, centerZ], floorMaterial);
    const wallHeight = r.component.dimensions?.height ?? DEFAULT_WALL_HEIGHT;
    // Four perimeter walls for this room's own footprint — a simple,
    // honest approximation (real floor plans share walls between adjacent
    // rooms; this doesn't dedupe shared walls yet, see module doc's scope).
    const walls: GeometryNode[] = [
      box(`${r.component.id}.wall.north`, "wall", { width: r.width, height: wallHeight, depth: WALL_THICKNESS }, [centerX, wallHeight / 2, r.y], wallMaterial),
      box(`${r.component.id}.wall.south`, "wall", { width: r.width, height: wallHeight, depth: WALL_THICKNESS }, [centerX, wallHeight / 2, r.y + r.length], wallMaterial),
      box(`${r.component.id}.wall.west`, "wall", { width: WALL_THICKNESS, height: wallHeight, depth: r.length }, [r.x, wallHeight / 2, centerZ], wallMaterial),
      box(`${r.component.id}.wall.east`, "wall", { width: WALL_THICKNESS, height: wallHeight, depth: r.length }, [r.x + r.width, wallHeight / 2, centerZ], wallMaterial),
    ];
    return group(r.component.id, r.component.label, [floor, ...walls], [0, 0, 0]);
  });
  return group("root", spec.identity.name, roomNodes);
}

/** Generic converter for anything that isn't room-shaped (a robot's parts, etc.): each dimensioned component becomes a box positioned by a simple flow layout; components without dimensions become empty groups (a placeholder a future domain-specific converter would refine — never guessed geometry). */
function convertGeneric(spec: DesignSpecification): GeometryNode {
  function convertComponent(c: DesignComponent, index: number): GeometryNode {
    const children = (c.components ?? []).map((child, i) => convertComponent(child, i));
    if (!c.dimensions) return group(c.id, c.label, children, [index * 1.5, 0, 0]);
    const { width, length, height } = c.dimensions;
    const node = box(c.id, c.label, { width, height: height ?? length, depth: length }, [index * (width + 0.3), (height ?? length) / 2, 0], c.materialRef);
    node.children = children;
    return node;
  }
  return group("root", spec.identity.name, spec.components.map((c, i) => convertComponent(c, i)));
}

/** Chooses the converter by the same "does this look like a floor plan" test preview-2d.ts uses, so a spec renders geometrically consistent with its own 2D preview. */
export function designToGeometry(spec: DesignSpecification): GeometrySpecification {
  const dimensionedComponents = spec.components.filter((c) => c.dimensions).length;
  const looksLikeFloorPlan = dimensionedComponents >= 2 && spec.components.every((c) => c.type === "room" || !c.dimensions);
  return {
    domain: spec.domain,
    type: spec.type,
    root: looksLikeFloorPlan ? convertArchitecture(spec) : convertGeneric(spec),
  };
}

/** Flattens a GeometrySpecification into a list of every node with world-space position resolved (summing transforms up the parent chain) — useful for a renderer adapter or a test that wants to check absolute positions without walking the tree itself. */
export function flattenGeometry(spec: GeometrySpecification): (GeometryNode & { worldPosition: [number, number, number] })[] {
  const result: (GeometryNode & { worldPosition: [number, number, number] })[] = [];
  function walk(node: GeometryNode, parentWorld: [number, number, number]) {
    const worldPosition: [number, number, number] = [
      parentWorld[0] + node.transform.position[0],
      parentWorld[1] + node.transform.position[1],
      parentWorld[2] + node.transform.position[2],
    ];
    result.push({ ...node, worldPosition });
    for (const child of node.children) walk(child, worldPosition);
  }
  walk(spec.root, [0, 0, 0]);
  return result;
}
