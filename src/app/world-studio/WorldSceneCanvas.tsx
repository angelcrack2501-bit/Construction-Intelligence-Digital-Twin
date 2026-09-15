"use client";

/**
 * The one new renderer this mission adds (section 18: "NO crear otro
 * renderer" beyond this) — walks a generic Scene (scene-graph/types.ts,
 * the SAME type Design Studio's data model already produces) and draws
 * each SceneEntity as a Three.js primitive chosen by `entity.type`. This is
 * genuinely a Scene renderer, not a World-specific one: point it at a Scene
 * built from a Design's geometry instead and it would draw that just as
 * well, since nothing here reads anything World-engine-specific off the
 * entity — only the generic id/type/label/transform/relations every Scene
 * already carries.
 *
 * AXON hydrogen-plant addition: entities of a known process-plant type get
 * a distinct shape (a tank is a cylinder, not a box) AND a color/pulse
 * driven by `entity.properties` (world-to-scene.ts's real pass-through of
 * the WorldEntity's own property bag) — e.g. a tank's fill color reflects
 * its ACTUAL `status` ("nominal"/"warning"/"venting"/"critical") computed
 * by hydrogen-plant.ts's real physics, not a cosmetic label. Every other
 * domain (the Golden Campus, naval, construction) is completely unaffected
 * — `entity.properties` is simply absent or ignored for their entity types.
 *
 * Industrial dressing (support legs, an elevated pipe rack connecting
 * `routesTo`-related equipment, a concrete plinth): all DERIVED from real
 * entity positions/relations, not hand-placed decoration — move an entity
 * via a WorldCommand and its legs, pipe runs, and plinth footprint all
 * recompute from the new state on the next render.
 */
import { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { OrbitControls, Grid, Html, useGLTF, Edges, ContactShadows } from "@react-three/drei";
import * as THREE from "three";
import type { Scene, SceneEntity } from "@/lib/scene-graph/types";
import { H2_STATUS_COLOR, H2_ALERT_STATUSES, H2_PULSING_STATUSES } from "./hydrogen-visual-tokens";

const TYPE_COLOR: Record<string, string> = {
  terrain: "#9ca88f",
  building: "#8896a8",
  road: "#4b5563",
  zone: "#f5d97a",
  sensor: "#e2532e",
  worker: "#2563eb",
  vehicle: "#2563eb",
  robot: "#2563eb",
  agent: "#2563eb",
};

const HYDROGEN_TYPES = new Set(["h2_storage_tank", "pem_electrolyzer", "compressor", "pressure_relief_valve", "fuel_cell"]);
/** Equipment that stands on the floor and gets steel support legs — the relief valve is mounted ON the tank, not the ground, so it's deliberately excluded. */
const LEGGED_TYPES = new Set(["h2_storage_tank", "pem_electrolyzer", "compressor", "fuel_cell"]);
const LEG_HEIGHT = 1.3;
const PIPE_RACK_Y = 7.5;

const H2_BASE_COLOR: Record<string, string> = {
  h2_storage_tank: "#38bdf8",
  pem_electrolyzer: "#14b8a6",
  compressor: "#64748b",
  pressure_relief_valve: "#94a3b8",
  fuel_cell: "#16a34a",
};

function statusOf(entity: SceneEntity): string | undefined {
  const status = entity.properties?.status;
  return typeof status === "string" ? status : undefined;
}

/**
 * The equipment's own material color — ALWAYS its real industrial base
 * color, never repainted by status. A tank stays tank-blue whether it's
 * nominal or critical; status is communicated separately by
 * `StatusBeacon` + a subtle emissive tint, the way a real HMI uses an
 * indicator lamp rather than recoloring the whole vessel.
 */
function colorFor(entity: SceneEntity): string {
  if (HYDROGEN_TYPES.has(entity.type)) return H2_BASE_COLOR[entity.type] ?? "#94a3b8";
  return TYPE_COLOR[entity.type] ?? "#94a3b8";
}

/** The status indicator color (beacon + emissive tint) — separate from the body's own material color. */
function indicatorColorFor(entity: SceneEntity): string {
  const status = statusOf(entity);
  return (status && H2_STATUS_COLOR[status]) || "#94a3b8";
}

function alertStateFor(status: string | undefined): { glow: boolean; pulsing: boolean } {
  return { glow: !!status && H2_ALERT_STATUSES.has(status), pulsing: !!status && H2_PULSING_STATUSES.has(status) };
}

function isAgentLike(entity: SceneEntity): boolean {
  return ["worker", "vehicle", "robot", "operator", "responder", "visitor", "drone_simulation", "agent"].includes(entity.type);
}

/** How high this entity's body floats above its own ground position — legged equipment sits on a steel frame, everything else (a building, a mounted valve) sits directly at its own position. */
function baseYOffset(entity: SceneEntity): number {
  return LEGGED_TYPES.has(entity.type) ? LEG_HEIGHT : 0;
}

/** World-space Y of the TOP of this entity's body — where a pipe riser should meet it. */
function topY(entity: SceneEntity): number {
  const sy = entity.transform.scale[1];
  return entity.transform.position[1] + baseYOffset(entity) + sy;
}

/**
 * Renders a real, Blender-generated GLB for a World entity that came from
 * the Design -> World bridge (design-bridge.ts sets metadata.assetRef,
 * world-to-scene.ts carries it into SceneEntity.assetRef) — the actual
 * payoff of closing that loop: a designed, approved, generated apartment
 * shows up in the World as its own real geometry, not a gray placeholder
 * box. Same `useGLTF` pattern as Design Studio's GeneratedModelViewer.tsx.
 */
function AssetEntityMesh({ url }: { url: string }) {
  const { scene } = useGLTF(url);
  return <primitive object={scene} />;
}

/**
 * A real Three.js material whose emissive intensity pulses (sine wave)
 * while the underlying simulation state is alarming — a live, state-driven
 * visual cue during playback, not a static red paint job. Emissive is kept
 * DARKER than the base color (a fixed dark tint, not the same hex at high
 * intensity) so a saturated alert color (e.g. critical red) pulses as a
 * glow around a still-legible base color instead of blowing out toward
 * white/yellow at the top of the pulse. `metalness`/`roughness` give
 * industrial equipment a brushed-steel finish instead of a flat toy color.
 */
function PulsingMaterial({
  color,
  emissiveColor,
  baseIntensity,
  pulsing,
  metalness = 0.55,
  roughness = 0.35,
}: {
  color: string;
  emissiveColor?: string;
  baseIntensity: number;
  pulsing: boolean;
  metalness?: number;
  roughness?: number;
}) {
  const ref = useRef<THREE.MeshStandardMaterial>(null);
  const emissive = useMemo(() => new THREE.Color(emissiveColor ?? color).multiplyScalar(0.5), [color, emissiveColor]);
  useFrame(({ clock }) => {
    if (ref.current && pulsing) {
      ref.current.emissiveIntensity = baseIntensity + Math.abs(Math.sin(clock.elapsedTime * 4)) * 0.5;
    }
  });
  return <meshStandardMaterial ref={ref} color={color} emissive={emissive} emissiveIntensity={baseIntensity} metalness={metalness} roughness={roughness} />;
}

/**
 * A small panel-lamp mounted on top of a piece of equipment — the ACTUAL
 * status readout in the 3D view (see `colorFor`'s doc comment for why the
 * body itself no longer changes color). `toneMapped={false}` keeps it
 * punchy like a real LED indicator regardless of scene exposure.
 */
function StatusBeacon({ color, pulsing, glow, y }: { color: string; pulsing: boolean; glow: boolean; y: number }) {
  const ref = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(({ clock }) => {
    if (ref.current && pulsing) {
      ref.current.emissiveIntensity = 0.6 + Math.abs(Math.sin(clock.elapsedTime * 4)) * 0.8;
    }
  });
  return (
    <mesh position={[0, y, 0]}>
      <sphereGeometry args={[0.16, 12, 12]} />
      <meshStandardMaterial ref={ref} color={color} emissive={color} emissiveIntensity={glow ? 0.6 : 0.25} toneMapped={false} />
    </mesh>
  );
}

/** Four steel support legs under a piece of equipment, from the concrete plinth up to where its body starts — a real structural read, not a floating box. */
function SupportLegs({ width, depth, height }: { width: number; depth: number; height: number }) {
  const legRadius = 0.14;
  const inset = 0.82;
  const positions: [number, number][] = [
    [(width / 2) * inset, (depth / 2) * inset],
    [-(width / 2) * inset, (depth / 2) * inset],
    [(width / 2) * inset, -(depth / 2) * inset],
    [-(width / 2) * inset, -(depth / 2) * inset],
  ];
  return (
    <group>
      {positions.map(([x, z], i) => (
        <mesh key={i} position={[x, height / 2, z]} castShadow>
          <cylinderGeometry args={[legRadius, legRadius, height, 8]} />
          <meshStandardMaterial color="#3f4a5a" metalness={0.7} roughness={0.4} />
        </mesh>
      ))}
      {/* Cross-bracing near the top for a real steel-frame silhouette */}
      <mesh position={[0, height * 0.85, 0]}>
        <boxGeometry args={[width * inset, 0.08, 0.08]} />
        <meshStandardMaterial color="#3f4a5a" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0, height * 0.85, 0]}>
        <boxGeometry args={[0.08, 0.08, depth * inset]} />
        <meshStandardMaterial color="#3f4a5a" metalness={0.7} roughness={0.4} />
      </mesh>
    </group>
  );
}

function HydrogenEntityMesh({ entity, selected }: { entity: SceneEntity; selected: boolean }) {
  const [sx, sy, sz] = entity.transform.scale;
  const bodyColor = colorFor(entity);
  const indicatorColor = indicatorColorFor(entity);
  const status = statusOf(entity);
  const { glow, pulsing } = alertStateFor(status);
  const baseIntensity = selected ? 0.6 : glow ? 0.28 : 0.03;
  const legged = LEGGED_TYPES.has(entity.type);
  const lift = legged ? LEG_HEIGHT : 0;
  const steel = "#3f4a5a";

  let body: React.ReactNode;
  let beaconY = sy / 2 + 0.32;
  if (entity.type === "h2_storage_tank") {
    const radius = Math.min(sx, sz) / 2;
    body = (
      <>
        <mesh castShadow receiveShadow>
          <cylinderGeometry args={[radius, radius, sy, 24]} />
          <PulsingMaterial color={selected ? "#fbbf24" : bodyColor} emissiveColor={selected ? "#fbbf24" : indicatorColor} baseIntensity={baseIntensity} pulsing={pulsing} />
          <Edges threshold={20} color="#0f172a" />
        </mesh>
        {/* Flange rings top/bottom + a mid-height catwalk ring — the detailing that reads as real vessel hardware instead of a plain cylinder. */}
        <mesh position={[0, sy / 2 - 0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius * 1.03, 0.06, 8, 28]} />
          <meshStandardMaterial color={steel} metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0, -sy / 2 + 0.18, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius * 1.03, 0.06, 8, 28]} />
          <meshStandardMaterial color={steel} metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius * 1.08, 0.035, 6, 28]} />
          <meshStandardMaterial color={steel} metalness={0.6} roughness={0.45} />
        </mesh>
      </>
    );
  } else if (entity.type === "pressure_relief_valve") {
    const isOpen = entity.properties?.is_open === true;
    const valveGlow = isOpen || glow;
    const valveColor = isOpen ? H2_STATUS_COLOR.venting : indicatorColor;
    beaconY = sy / 2 + 0.22;
    body = (
      <>
        <mesh castShadow rotation={isOpen ? [0, 0, Math.PI] : [0, 0, 0]}>
          <coneGeometry args={[Math.max(sx, sz) / 2, sy, 12]} />
          <PulsingMaterial color={selected ? "#fbbf24" : bodyColor} emissiveColor={selected ? "#fbbf24" : valveColor} baseIntensity={selected ? 0.6 : valveGlow ? 0.5 : 0.05} pulsing={isOpen || pulsing} metalness={0.75} roughness={0.25} />
          <Edges threshold={20} color="#0f172a" />
        </mesh>
        {/* Handwheel — a real relief valve reads instantly, not as a generic cone. */}
        <mesh position={[0, sy / 2 + 0.08, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.22, 0.035, 6, 16]} />
          <meshStandardMaterial color={steel} metalness={0.8} roughness={0.25} />
        </mesh>
      </>
    );
  } else {
    body = (
      <mesh castShadow receiveShadow scale={[sx, sy, sz]}>
        <boxGeometry args={[1, 1, 1]} />
        <PulsingMaterial color={selected ? "#fbbf24" : bodyColor} emissiveColor={selected ? "#fbbf24" : indicatorColor} baseIntensity={baseIntensity} pulsing={pulsing} />
        <Edges threshold={20} color="#0f172a" />
      </mesh>
    );
  }

  return (
    <group>
      {legged && <SupportLegs width={sx} depth={sz} height={lift} />}
      <group position={[0, lift + sy / 2, 0]}>
        {body}
        <StatusBeacon color={indicatorColor} pulsing={pulsing} glow={glow} y={beaconY} />
      </group>
    </group>
  );
}

function EntityMesh({ entity, selected, onSelect }: { entity: SceneEntity; selected: boolean; onSelect: (id: string) => void }) {
  const [x, y, z] = entity.transform.position;
  const [sx, sy, sz] = entity.transform.scale;
  const color = colorFor(entity);
  const agent = isAgentLike(entity);

  return (
    <group position={[x, y, z]} onClick={(e) => { e.stopPropagation(); onSelect(entity.id); }}>
      {entity.assetRef ? (
        <AssetEntityMesh url={entity.assetRef} />
      ) : HYDROGEN_TYPES.has(entity.type) ? (
        <HydrogenEntityMesh entity={entity} selected={selected} />
      ) : agent ? (
        <mesh castShadow>
          <sphereGeometry args={[Math.max(sx, sy, sz, 1) * 0.6, 16, 16]} />
          <meshStandardMaterial color={color} emissive={selected ? "#fbbf24" : "#000000"} emissiveIntensity={selected ? 0.6 : 0} />
        </mesh>
      ) : entity.type === "zone" ? (
        <mesh rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[sx, sz]} />
          <meshStandardMaterial color={color} transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      ) : (
        <mesh castShadow receiveShadow scale={[sx, sy, sz]}>
          <boxGeometry args={[1, 1, 1]} />
          <meshStandardMaterial color={color} emissive={selected ? "#fbbf24" : "#000000"} emissiveIntensity={selected ? 0.5 : 0} />
        </mesh>
      )}
      {selected && (
        <Html distanceFactor={20} position={[0, Math.max(sy, 1) + (HYDROGEN_TYPES.has(entity.type) ? LEG_HEIGHT + 1.5 : 1.5), 0]}>
          <div className="whitespace-nowrap rounded bg-slate-900/90 px-2 py-1 text-[11px] font-medium text-white shadow">{entity.label}</div>
        </Html>
      )}
    </group>
  );
}

/** A straight pipe segment between two world-space points — used three at a time (riser / horizontal run / riser) to draw an elevated pipe-rack connection between two pieces of equipment, matching a real plant's overhead piping rather than a line drawn straight through the equipment bodies. */
function PipeSegment({ from, to }: { from: [number, number, number]; to: [number, number, number] }) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const len = direction.length();
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), len > 0 ? direction.clone().normalize() : new THREE.Vector3(0, 1, 0));
    return { position: mid.toArray() as [number, number, number], quaternion: quat, length: len };
  }, [from, to]);

  if (length < 0.01) return null;
  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[0.16, 0.16, length, 8]} />
      <meshStandardMaterial color="#5b7c99" metalness={0.65} roughness={0.3} />
    </mesh>
  );
}

/** An elevated pipe-rack run connecting two related pieces of equipment: riser up from A, horizontal run at rack height, riser down into B — derived purely from the two entities' real positions/heights, recomputed every render. */
function PipeRun({ a, b }: { a: SceneEntity; b: SceneEntity }) {
  const [xA, , zA] = a.transform.position;
  const [xB, , zB] = b.transform.position;
  const topA = topY(a);
  const topB = topY(b);
  return (
    <group>
      <PipeSegment from={[xA, topA, zA]} to={[xA, PIPE_RACK_Y, zA]} />
      <PipeSegment from={[xA, PIPE_RACK_Y, zA]} to={[xB, PIPE_RACK_Y, zB]} />
      <PipeSegment from={[xB, PIPE_RACK_Y, zB]} to={[xB, topB, zB]} />
    </group>
  );
}

/** A painted safety-yellow perimeter stripe along the concrete pad's edge — the standard industrial floor marking that reads instantly as "real plant floor" rather than a flat gray slab. */
function HazardStripe({ bounds }: { bounds: { cx: number; cz: number; w: number; d: number } }) {
  const stripeWidth = 0.35;
  const y = 0.006;
  return (
    <group position={[bounds.cx, y, bounds.cz]}>
      <mesh position={[0, 0, -bounds.d / 2 + stripeWidth / 2]}>
        <boxGeometry args={[bounds.w, 0.01, stripeWidth]} />
        <meshStandardMaterial color="#f5c518" roughness={0.6} />
      </mesh>
      <mesh position={[0, 0, bounds.d / 2 - stripeWidth / 2]}>
        <boxGeometry args={[bounds.w, 0.01, stripeWidth]} />
        <meshStandardMaterial color="#f5c518" roughness={0.6} />
      </mesh>
      <mesh position={[-bounds.w / 2 + stripeWidth / 2, 0, 0]}>
        <boxGeometry args={[stripeWidth, 0.01, bounds.d]} />
        <meshStandardMaterial color="#f5c518" roughness={0.6} />
      </mesh>
      <mesh position={[bounds.w / 2 - stripeWidth / 2, 0, 0]}>
        <boxGeometry args={[stripeWidth, 0.01, bounds.d]} />
        <meshStandardMaterial color="#f5c518" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** The concrete foundation the whole hydrogen plant cluster sits on — its footprint is computed from the real bounding box of the hydrogen entities, not a fixed hand-placed size. */
function ConcretePad({ entities }: { entities: SceneEntity[] }) {
  const bounds = useMemo(() => {
    const h2 = entities.filter((e) => HYDROGEN_TYPES.has(e.type));
    if (h2.length === 0) return null;
    const xs = h2.map((e) => e.transform.position[0]);
    const zs = h2.map((e) => e.transform.position[2]);
    const margin = 4;
    const minX = Math.min(...xs) - margin;
    const maxX = Math.max(...xs) + margin;
    const minZ = Math.min(...zs) - margin;
    const maxZ = Math.max(...zs) + margin;
    return { cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, w: maxX - minX, d: maxZ - minZ };
  }, [entities]);

  if (!bounds) return null;
  return (
    <>
      <mesh position={[bounds.cx, -0.2, bounds.cz]} receiveShadow>
        <boxGeometry args={[bounds.w, 0.4, bounds.d]} />
        <meshStandardMaterial color="#8a8f98" roughness={0.9} metalness={0.05} />
      </mesh>
      <HazardStripe bounds={bounds} />
    </>
  );
}

export function WorldSceneCanvas({ scene, selectedId, onSelect }: { scene: Scene; selectedId?: string | null; onSelect?: (id: string) => void }) {
  const camera = scene.cameras[0];
  const entities = useMemo(() => flattenAll(scene.entities), [scene]);
  const hasHydrogen = useMemo(() => entities.some((e) => HYDROGEN_TYPES.has(e.type)), [entities]);

  const pipeRuns = useMemo(() => {
    if (!hasHydrogen) return [];
    const byId = new Map(entities.map((e) => [e.id, e]));
    const runs: { a: SceneEntity; b: SceneEntity }[] = [];
    for (const e of entities) {
      if (!HYDROGEN_TYPES.has(e.type)) continue;
      for (const rel of e.relations) {
        if (rel.type !== "routesTo") continue;
        const target = byId.get(rel.targetId);
        if (target) runs.push({ a: e, b: target });
      }
    }
    return runs;
  }, [entities, hasHydrogen]);

  return (
    <div className={`h-full w-full overflow-hidden rounded-lg border ${hasHydrogen ? "border-slate-800 bg-[#0b1120]" : "border-slate-200 bg-slate-100"}`}>
      <Canvas shadows camera={{ position: camera?.position ?? [40, 30, 40], fov: camera?.fov ?? 50 }}>
        {hasHydrogen && <fog attach="fog" args={["#0b1120", 60, 160]} />}
        <ambientLight intensity={hasHydrogen ? 0.25 : 0.7} />
        {hasHydrogen && <hemisphereLight args={["#7dd3fc", "#0b1120", 0.4]} />}
        <directionalLight position={[30, 40, 20]} intensity={hasHydrogen ? 0.75 : 0.9} castShadow shadow-mapSize={[2048, 2048]} />
        {hasHydrogen && <directionalLight position={[-25, 18, -22]} intensity={0.2} color="#94a3b8" />}
        {hasHydrogen && <pointLight position={[0, 15, 0]} intensity={0.4} color="#38bdf8" />}
        {hasHydrogen && <ContactShadows position={[0, 0.01, 0]} opacity={0.55} blur={2.2} far={16} scale={40} color="#000000" />}
        <Grid
          args={[120, 120]}
          cellColor={hasHydrogen ? "#1e293b" : "#cbd5e1"}
          sectionColor={hasHydrogen ? "#334155" : "#94a3b8"}
          position={[0, -0.02, 0]}
          fadeDistance={hasHydrogen ? 90 : 200}
        />
        <ConcretePad entities={entities} />
        <Suspense fallback={null}>
          {pipeRuns.map((run, i) => (
            <PipeRun key={i} a={run.a} b={run.b} />
          ))}
          {entities.map((e) => (
            <EntityMesh key={e.id} entity={e} selected={e.id === selectedId} onSelect={onSelect ?? (() => {})} />
          ))}
        </Suspense>
        <OrbitControls makeDefault target={camera?.lookAt ?? [0, 0, 0]} />
      </Canvas>
    </div>
  );
}

function flattenAll(entities: SceneEntity[]): SceneEntity[] {
  const result: SceneEntity[] = [];
  function walk(list: SceneEntity[]) {
    for (const e of list) {
      result.push(e);
      walk(e.children);
    }
  }
  walk(entities);
  return result;
}
