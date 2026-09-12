"use client";

import { memo, useRef, useState, type RefObject } from "react";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, Text, Environment, Lightformer, ContactShadows } from "@react-three/drei";
import type { TwinTowerModel, TwinFloorModel } from "@/lib/twin/queries";
import type { MepSegmentView } from "@/lib/twin/mep";
import type { RoomView } from "@/lib/twin/rooms";
import type { FinishSelection } from "@/lib/twin/finish-selection";
import { PROJECT_COMPLETION_MONTH } from "@/lib/twin/types";
import { useTwinSelect } from "./use-twin-select";
import { UnitInteriorView } from "./UnitInteriorView";
import { PeopleCluster, TreeCluster, CarCluster, StreetFurnitureCluster, stableHash, type ShowroomPerson, type ShowroomCar } from "./ShowroomDressing";
import { useExplodedView, useExplodeOffset } from "./useExplodedView";
import { CinematicCameraRig, type CameraWaypoint } from "./useCinematicPath";
import { useSceneRecorder, useRecordingFormatLabel } from "./useSceneRecorder";
import { CinematicToolsPanel } from "./CinematicToolsPanel";

const FLOOR_HEIGHT = 0.5;
const CELL_SIZE = 0.7;
const CELL_GAP = 0.15;
const FOUNDATION_HEIGHT = 0.35;
const TOWER_SPACING = 4.2;

// Construction-stage material palette — deliberately distinct from the
// generic status colors used elsewhere in the app (badges, findings), since
// this is meant to *look* like a real jobsite: raw concrete mid-build vs. a
// finished facade, not just a colored status chip.
const CONCRETE_COLOR = "#a8a29e";
const FINISHED_COLOR = "#f1ece0";
const WINDOW_COLOR = "#7dd3fc";
const GHOST_COLOR = "#cbd5e1";
const DELAYED_TINT = "#ef4444";
const SELECTED_TINT = "#f59e0b";
const ELECTRICAL_COLOR = "#f97316";
const HYDRO_COLOR = "#2563eb";
const BRICK_COLOR = "#9a4b3a";
const RAILING_COLOR = "#52525b";

export interface LayerState {
  structure: boolean;
  electrical: boolean;
  hydro: boolean;
  xray: boolean;
  /** "Modo Showroom" — populates the scene with people/trees/cars/street furniture for sales renders. Auto-suppressed whenever a technical layer (MEP or X-Ray) is on. */
  showroom: boolean;
}

/** Fraction of finished units that get a person on their balcony — sparse, like a real marketing render, not one per unit. */
const BALCONY_PERSON_RATE = 4;

function rowX(count: number): number[] {
  const totalWidth = count * CELL_SIZE + (count - 1) * CELL_GAP;
  const start = -totalWidth / 2 + CELL_SIZE / 2;
  return Array.from({ length: count }, (_, i) => start + i * (CELL_SIZE + CELL_GAP));
}

const useSelect = useTwinSelect;

/**
 * Renders one construction element at its real, current stage:
 *  - NOT_STARTED: hidden except for a faint transparent wireframe ghost of
 *    where it will eventually be — and NOT clickable, matching the brief
 *    ("selecting a floor/unit" only applies to obra-gris or finished work).
 *  - IN_PROGRESS: solid raw-concrete box — no facade, no windows.
 *  - DELAYED: the same raw-concrete box, with a red tint so the schedule
 *    problem stays visible even in the more realistic rendering.
 *  - COMPLETED: a finished-facade box with a simple glass window inset.
 *  `xray` fades a built (non-ghost) volume to reveal the MEP networks that
 *  run alongside/behind it, without hiding it — it stays clickable.
 */
function ConstructionVolume({
  args,
  position,
  status,
  onClick,
  highlighted,
  plain = false,
  xray = false,
  brickVariant = false,
}: {
  args: [number, number, number];
  position: [number, number, number];
  status: string;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  highlighted?: boolean;
  /** Structural elements (floor slabs, foundation) skip the finished-facade window treatment — it doesn't make sense on a flat slab. */
  plain?: boolean;
  xray?: boolean;
  /** Alternates finished units between exposed-brick and stucco facades for visual variety, matching real mixed-material buildings. */
  brickVariant?: boolean;
}) {
  if (status === "NOT_STARTED") {
    return (
      <mesh position={position}>
        <boxGeometry args={args} />
        <meshBasicMaterial color={GHOST_COLOR} wireframe transparent opacity={0.25} depthWrite={false} />
      </mesh>
    );
  }

  const isCompleted = status === "COMPLETED" && !plain;
  const isDelayed = status === "DELAYED";
  const facadeColor = brickVariant ? BRICK_COLOR : FINISHED_COLOR;

  return (
    <group>
      <mesh position={position} onClick={onClick}>
        <boxGeometry args={args} />
        <meshStandardMaterial
          color={isCompleted ? facadeColor : CONCRETE_COLOR}
          roughness={isCompleted ? (brickVariant ? 0.85 : 0.5) : 0.95}
          metalness={0}
          emissive={highlighted ? SELECTED_TINT : isDelayed ? DELAYED_TINT : "#000000"}
          emissiveIntensity={highlighted ? 0.6 : isDelayed ? 0.3 : 0}
          transparent={xray}
          opacity={xray ? 0.15 : 1}
          depthWrite={!xray}
        />
      </mesh>
      {isCompleted && (
        <>
          {/* Reflective glass window */}
          <mesh position={[position[0], position[1] + args[1] * 0.12, position[2] + args[2] / 2 + 0.005]}>
            <planeGeometry args={[args[0] * 0.55, args[1] * 0.4]} />
            <meshStandardMaterial
              color={WINDOW_COLOR}
              emissive={WINDOW_COLOR}
              emissiveIntensity={0.15}
              roughness={0.05}
              metalness={0.9}
              transparent
              opacity={xray ? 0.15 : 0.65}
              depthWrite={!xray}
            />
          </mesh>
          {/* Balcony slab + metal railing */}
          <mesh position={[position[0], position[1] - args[1] * 0.32, position[2] + args[2] / 2 + 0.09]}>
            <boxGeometry args={[args[0] * 0.8, 0.04, 0.16]} />
            <meshStandardMaterial color={facadeColor} roughness={0.8} transparent={xray} opacity={xray ? 0.15 : 1} depthWrite={!xray} />
          </mesh>
          <mesh position={[position[0], position[1] - args[1] * 0.15, position[2] + args[2] / 2 + 0.16]}>
            <boxGeometry args={[args[0] * 0.8, 0.14, 0.02]} />
            <meshStandardMaterial color={RAILING_COLOR} roughness={0.3} metalness={0.8} transparent={xray} opacity={xray ? 0.15 : 1} depthWrite={!xray} />
          </mesh>
        </>
      )}
    </group>
  );
}

/** Same ghost/solid status language as ConstructionVolume, but for MEP network runs — a fixed network color instead of concrete/facade. */
function MepVolume({
  args,
  position,
  status,
  color,
  onClick,
  highlighted,
}: {
  args: [number, number, number];
  position: [number, number, number];
  status: string;
  color: string;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  highlighted?: boolean;
}) {
  if (status === "NOT_STARTED") {
    return (
      <mesh position={position}>
        <boxGeometry args={args} />
        <meshBasicMaterial color={color} wireframe transparent opacity={0.3} depthWrite={false} />
      </mesh>
    );
  }
  return (
    <mesh position={position} onClick={onClick}>
      <boxGeometry args={args} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={0.4} emissive={highlighted ? SELECTED_TINT : "#000000"} emissiveIntensity={highlighted ? 0.6 : 0} />
    </mesh>
  );
}

interface TowerMeshProps {
  tower: TwinTowerModel;
  mepSegments: MepSegmentView[];
  offsetX: number;
  layers: LayerState;
  showroomActive: boolean;
  explodeFactorRef: RefObject<number>;
  selectedTowerId?: string;
  selectedFloorId?: string;
  selectedElementId?: string;
  selectedMepId?: string;
}

/** How far (in world units) the MEP "spine" — vertical shafts + underground mains — pulls away from the structure at full explosion. Floor-level conduits in FloorGroup use the same magnitude so the whole network layer moves as one piece. */
const MEP_EXPLODE_Z = 0.7;

/**
 * Memoized because `explodeFactorRef` is a stable ref (mutated, never replaced) and the
 * cinematic recorder re-renders its parent ~10x/sec for the progress bar — without this,
 * every one of those unrelated parent re-renders would re-diff the whole tower (hundreds
 * of meshes) for nothing, working against the exact 60fps goal the explode/recorder
 * features exist to not compromise.
 */
const TowerMesh = memo(function TowerMesh({ tower, mepSegments, offsetX, layers, showroomActive, explodeFactorRef, selectedTowerId, selectedFloorId, selectedElementId, selectedMepId }: TowerMeshProps) {
  const select = useSelect();
  const maxCells = Math.max(...tower.floors.map((f) => f.cells.length), 1);
  const footprintWidth = maxCells * CELL_SIZE + (maxCells - 1) * CELL_GAP + 0.3;
  const totalHeight = tower.floorsCount * FLOOR_HEIGHT;
  const isSelectedTower = selectedTowerId === tower.id;
  const mepSpineRef = useExplodeOffset(explodeFactorRef, [0, 0, MEP_EXPLODE_Z]);

  function stop(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
  }

  const electricalZ = footprintWidth * 0.3 + 0.35;
  const hydroZ = electricalZ + 0.32;
  const mepWidth = footprintWidth * 0.7;

  const byTypeAndCode = (networkType: string, segmentType: string, floorLevel?: number) =>
    mepSegments.find((s) => s.networkType === networkType && s.segmentType === segmentType && (floorLevel === undefined || s.floorLevel === floorLevel));

  return (
    <group position={[offsetX, 0, 0]}>
      {isSelectedTower && (
        <mesh position={[0, totalHeight / 2, 0]}>
          <boxGeometry args={[footprintWidth + 0.3, totalHeight + FOUNDATION_HEIGHT + 0.3, footprintWidth * 0.6 + 0.3]} />
          <meshBasicMaterial color={SELECTED_TINT} wireframe transparent opacity={0.5} />
        </mesh>
      )}

      {layers.structure && tower.foundation && (
        <ConstructionVolume
          args={[footprintWidth, FOUNDATION_HEIGHT, footprintWidth * 0.6]}
          position={[0, -FOUNDATION_HEIGHT / 2, 0]}
          status={tower.foundation.status}
          plain
          xray={layers.xray}
          highlighted={selectedElementId === tower.foundation.id}
          onClick={(e) => {
            stop(e);
            select({ tower: tower.id, element: tower.foundation!.id, floor: undefined, mep: undefined });
          }}
        />
      )}

      {layers.structure && tower.core && (
        <ConstructionVolume
          args={[0.18, totalHeight, 0.18]}
          position={[0, totalHeight / 2, 0]}
          status={tower.core.status}
          plain
          xray={layers.xray}
          highlighted={selectedElementId === tower.core.id}
          onClick={(e) => {
            stop(e);
            select({ tower: tower.id, element: tower.core!.id, floor: undefined, mep: undefined });
          }}
        />
      )}

      <Text
        position={[0, totalHeight + 0.55, 0]}
        fontSize={0.28}
        color="#0f172a"
        anchorX="center"
        anchorY="bottom"
        onClick={(e) => {
          stop(e);
          select({ tower: tower.id, element: undefined, floor: undefined, mep: undefined });
        }}
      >
        {tower.name}
      </Text>

      {/* Underground mains + vertical shafts — the tower-wide MEP "spine" — pull away from the structure together with the per-floor branches in FloorGroup, at the same Z magnitude, so the whole network reads as one continuous layer while exploded. */}
      <group ref={mepSpineRef}>
        {layers.electrical &&
          (() => {
            const seg = byTypeAndCode("ELECTRICAL", "UNDERGROUND_MAIN");
            if (!seg) return null;
            return (
              <MepVolume
                args={[1.4, 0.14, 0.14]}
                position={[-footprintWidth / 2 - 0.7, -0.42, electricalZ]}
                status={seg.status}
                color={ELECTRICAL_COLOR}
                highlighted={selectedMepId === seg.id}
                onClick={(e) => {
                  stop(e);
                  select({ tower: tower.id, mep: seg.id, element: undefined, floor: undefined });
                }}
              />
            );
          })()}
        {layers.hydro &&
          (() => {
            const seg = byTypeAndCode("HYDROSANITARY", "UNDERGROUND_MAIN");
            if (!seg) return null;
            return (
              <MepVolume
                args={[1.4, 0.14, 0.14]}
                position={[-footprintWidth / 2 - 0.7, -0.42, hydroZ]}
                status={seg.status}
                color={HYDRO_COLOR}
                highlighted={selectedMepId === seg.id}
                onClick={(e) => {
                  stop(e);
                  select({ tower: tower.id, mep: seg.id, element: undefined, floor: undefined });
                }}
              />
            );
          })()}

        {layers.electrical &&
          (() => {
            const seg = byTypeAndCode("ELECTRICAL", "VERTICAL_SHAFT");
            if (!seg) return null;
            return (
              <MepVolume
                args={[0.12, totalHeight, 0.12]}
                position={[0, totalHeight / 2, electricalZ]}
                status={seg.status}
                color={ELECTRICAL_COLOR}
                highlighted={selectedMepId === seg.id}
                onClick={(e) => {
                  stop(e);
                  select({ tower: tower.id, mep: seg.id, element: undefined, floor: undefined });
                }}
              />
            );
          })()}
        {layers.hydro &&
          (() => {
            const seg = byTypeAndCode("HYDROSANITARY", "VERTICAL_SHAFT");
            if (!seg) return null;
            return (
              <MepVolume
                args={[0.12, totalHeight, 0.12]}
                position={[0, totalHeight / 2, hydroZ]}
                status={seg.status}
                color={HYDRO_COLOR}
                highlighted={selectedMepId === seg.id}
                onClick={(e) => {
                  stop(e);
                  select({ tower: tower.id, mep: seg.id, element: undefined, floor: undefined });
                }}
              />
            );
          })()}
      </group>

      {tower.floors.map((floor, idx) => (
        <FloorGroup
          key={floor.id}
          floor={floor}
          idx={idx}
          towerId={tower.id}
          footprintWidth={footprintWidth}
          electricalZ={electricalZ}
          hydroZ={hydroZ}
          mepWidth={mepWidth}
          layers={layers}
          showroomActive={showroomActive}
          explodeFactorRef={explodeFactorRef}
          selectedFloorId={selectedFloorId}
          selectedElementId={selectedElementId}
          selectedMepId={selectedMepId}
          electricalConduit={byTypeAndCode("ELECTRICAL", "FLOOR_CONDUIT", floor.level)}
          hydroConduit={byTypeAndCode("HYDROSANITARY", "FLOOR_CONDUIT", floor.level)}
          panel={byTypeAndCode("ELECTRICAL", "PANEL", floor.level)}
        />
      ))}
    </group>
  );
});

interface FloorGroupProps {
  floor: TwinFloorModel;
  idx: number;
  towerId: string;
  footprintWidth: number;
  electricalZ: number;
  hydroZ: number;
  mepWidth: number;
  layers: LayerState;
  showroomActive: boolean;
  explodeFactorRef: RefObject<number>;
  selectedFloorId?: string;
  selectedElementId?: string;
  selectedMepId?: string;
  electricalConduit?: MepSegmentView;
  hydroConduit?: MepSegmentView;
  panel?: MepSegmentView;
}

/** How far each floor separates vertically from the one below it, per unit of explosion — floors fan out with height, like a real exploded-assembly diagram. */
const FLOOR_EXPLODE_GAP = 0.4;
/** How far the facade recedes (away from the camera) at full explosion, revealing the core and MEP running behind it. */
const FACADE_EXPLODE_Z = 1.1;

function FloorGroup({
  floor,
  idx,
  towerId,
  footprintWidth,
  electricalZ,
  hydroZ,
  mepWidth,
  layers,
  showroomActive,
  explodeFactorRef,
  selectedFloorId,
  selectedElementId,
  selectedMepId,
  electricalConduit,
  hydroConduit,
  panel,
}: FloorGroupProps) {
  const select = useSelect();
  const y = idx * FLOOR_HEIGHT;
  const xs = rowX(floor.cells.length);
  const isSelectedFloor = selectedFloorId === floor.id;
  const floorVisible = floor.status !== "NOT_STARTED";

  const floorRef = useExplodeOffset(explodeFactorRef, [0, idx * FLOOR_EXPLODE_GAP, 0]);
  const facadeRef = useExplodeOffset(explodeFactorRef, [0, 0, -FACADE_EXPLODE_Z]);
  const mepRef = useExplodeOffset(explodeFactorRef, [0, 0, MEP_EXPLODE_Z]);

  function stop(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
  }

  const balconyPeople: ShowroomPerson[] = [];
  if (showroomActive) {
    floor.cells.forEach((cell, ci) => {
      if (cell.status === "COMPLETED" && stableHash(cell.id) % BALCONY_PERSON_RATE === 0) {
        const cellHeight = FLOOR_HEIGHT * 0.7;
        const cellDepth = CELL_SIZE * 0.85;
        balconyPeople.push({
          position: [xs[ci], y + FLOOR_HEIGHT * 0.45 - cellHeight * 0.32 + 0.03, cellDepth / 2 + 0.12],
          scale: 0.28,
          colorIdx: stableHash(cell.id),
        });
      }
    });
  }

  return (
    <group ref={floorRef}>
      {layers.structure && (
        <ConstructionVolume
          args={[footprintWidth, 0.04, footprintWidth * 0.6]}
          position={[0, y + 0.02, 0]}
          status={floor.status}
          plain
          xray={layers.xray}
          highlighted={isSelectedFloor}
          onClick={
            floorVisible
              ? (e) => {
                  stop(e);
                  select({ tower: towerId, floor: floor.id, element: undefined, mep: undefined });
                }
              : undefined
          }
        />
      )}

      {layers.structure && (
        <group ref={facadeRef}>
          {floor.cells.map((cell, ci) => (
            <ConstructionVolume
              key={cell.id}
              args={[CELL_SIZE * 0.85, FLOOR_HEIGHT * 0.7, CELL_SIZE * 0.85]}
              position={[xs[ci], y + FLOOR_HEIGHT * 0.45, 0]}
              status={cell.status}
              xray={layers.xray}
              brickVariant={ci % 2 === 0}
              highlighted={selectedElementId === cell.id}
              onClick={
                cell.status !== "NOT_STARTED"
                  ? (e) => {
                      stop(e);
                      select({ tower: towerId, element: cell.id, floor: floor.id, mep: undefined, room: undefined });
                    }
                  : undefined
              }
            />
          ))}
          {showroomActive && <PeopleCluster people={balconyPeople} />}
        </group>
      )}

      <group ref={mepRef}>
        {layers.electrical && electricalConduit && (
          <MepVolume
            args={[mepWidth, 0.1, 0.1]}
            position={[0, y + FLOOR_HEIGHT * 0.5, electricalZ]}
            status={electricalConduit.status}
            color={ELECTRICAL_COLOR}
            highlighted={selectedMepId === electricalConduit.id}
            onClick={(e) => {
              stop(e);
              select({ tower: towerId, mep: electricalConduit.id, element: undefined, floor: undefined });
            }}
          />
        )}
        {layers.hydro && hydroConduit && (
          <MepVolume
            args={[mepWidth, 0.1, 0.1]}
            position={[0, y + FLOOR_HEIGHT * 0.5, hydroZ]}
            status={hydroConduit.status}
            color={HYDRO_COLOR}
            highlighted={selectedMepId === hydroConduit.id}
            onClick={(e) => {
              stop(e);
              select({ tower: towerId, mep: hydroConduit.id, element: undefined, floor: undefined });
            }}
          />
        )}
        {layers.electrical && panel && (
          <MepVolume
            args={[0.3, 0.35, 0.12]}
            position={[footprintWidth / 2 - 0.2, y + 0.2, electricalZ]}
            status={panel.status}
            color={ELECTRICAL_COLOR}
            highlighted={selectedMepId === panel.id}
            onClick={(e) => {
              stop(e);
              select({ tower: towerId, mep: panel.id, element: undefined, floor: undefined });
            }}
          />
        )}
      </group>
    </group>
  );
}

/** Month 0: nothing built yet — just the lot, with a shallow excavation pit marking where each tower will rise, plus the underground utility mains that predate the structure. */
function SitePit({ offsetX, mepSegments, layers, selectedMepId }: { offsetX: number; mepSegments: MepSegmentView[]; layers: LayerState; selectedMepId?: string }) {
  const select = useSelect();
  function stop(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
  }
  const electricalMain = mepSegments.find((s) => s.networkType === "ELECTRICAL" && s.segmentType === "UNDERGROUND_MAIN");
  const hydroMain = mepSegments.find((s) => s.networkType === "HYDROSANITARY" && s.segmentType === "UNDERGROUND_MAIN");
  return (
    <group position={[offsetX, 0, 0]}>
      <mesh position={[0, -0.15, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[3.2, 2.2]} />
        <meshStandardMaterial color="#78543a" roughness={1} />
      </mesh>
      {layers.electrical && electricalMain && (
        <MepVolume
          args={[2.6, 0.14, 0.14]}
          position={[0, -0.2, -0.35]}
          status={electricalMain.status}
          color={ELECTRICAL_COLOR}
          highlighted={selectedMepId === electricalMain.id}
          onClick={(e) => {
            stop(e);
            select({ mep: electricalMain.id, tower: undefined, element: undefined, floor: undefined });
          }}
        />
      )}
      {layers.hydro && hydroMain && (
        <MepVolume
          args={[2.6, 0.14, 0.14]}
          position={[0, -0.2, 0.35]}
          status={hydroMain.status}
          color={HYDRO_COLOR}
          highlighted={selectedMepId === hydroMain.id}
          onClick={(e) => {
            stop(e);
            select({ mep: hydroMain.id, tower: undefined, element: undefined, floor: undefined });
          }}
        />
      )}
    </group>
  );
}

/**
 * Once every tower is actually complete (verified against the schedule
 * engine — see PROJECT_COMPLETION_MONTH), the bare construction ground plane
 * is dressed up with basic landscaping: a central access road connecting the
 * towers, a walkway to each entrance, and green space around each building —
 * so the finished state reads as a delivered residential community, not an
 * abandoned construction site.
 */
const FENCE_COLOR = "#78716c";
const FENCE_HEIGHT = 0.45;

function FenceRun({ position, length, alongX }: { position: [number, number, number]; length: number; alongX: boolean }) {
  const size: [number, number, number] = alongX ? [length, FENCE_HEIGHT, 0.06] : [0.06, FENCE_HEIGHT, length];
  return (
    <mesh position={[position[0], FENCE_HEIGHT / 2, position[2]]}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={FENCE_COLOR} roughness={0.8} metalness={0.2} />
    </mesh>
  );
}

/**
 * Once every tower is actually complete (verified against the schedule
 * engine — see PROJECT_COMPLETION_MONTH), the bare construction ground plane
 * is dressed up as a delivered residential community: a perimeter fence
 * with a gated vehicle entrance, a central access road connecting the
 * towers, a walkway to each entrance, and green space around each building.
 */
function SiteLandscaping({ towerXs }: { towerXs: number[] }) {
  const spanWidth = Math.max(...towerXs) - Math.min(...towerXs) + 3.4;
  const minX = Math.min(...towerXs) - 2.4;
  const maxX = Math.max(...towerXs) + 2.4;
  const minZ = -3.6;
  const maxZ = 3.6;
  const gateHalfWidth = 1.1;

  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.53, -0.2]}>
        <planeGeometry args={[spanWidth, 1.3]} />
        <meshStandardMaterial color="#9ca3af" roughness={0.95} />
      </mesh>
      {towerXs.map((x) => (
        <group key={x}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, -0.535, 0.55]}>
            <planeGeometry args={[0.9, 1.5]} />
            <meshStandardMaterial color="#b8bcc2" roughness={0.9} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, -0.52, 2.7]}>
            <planeGeometry args={[3.4, 2.8]} />
            <meshStandardMaterial color="#7cb87a" roughness={1} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, -0.52, -2.7]}>
            <planeGeometry args={[3.4, 2.8]} />
            <meshStandardMaterial color="#7cb87a" roughness={1} />
          </mesh>
        </group>
      ))}

      {/* Perimeter fence with a gated vehicle entrance aligned with the access road */}
      <FenceRun position={[(minX + maxX) / 2, 0, maxZ]} length={maxX - minX} alongX />
      <FenceRun position={[minX, 0, (minZ + maxZ) / 2]} length={maxZ - minZ} alongX={false} />
      <FenceRun position={[maxX, 0, (minZ + maxZ) / 2]} length={maxZ - minZ} alongX={false} />
      <FenceRun position={[(minX + -gateHalfWidth) / 2, 0, minZ]} length={-gateHalfWidth - minX} alongX />
      <FenceRun position={[(gateHalfWidth + maxX) / 2, 0, minZ]} length={maxX - gateHalfWidth} alongX />
    </group>
  );
}

function LayerControls({ layers, setLayers }: { layers: LayerState; setLayers: (l: LayerState) => void }) {
  const toggle = (key: keyof LayerState) => setLayers({ ...layers, [key]: !layers[key] });
  const showroomSuppressed = layers.showroom && (layers.electrical || layers.hydro || layers.xray);
  return (
    <div className="pointer-events-auto absolute right-4 top-4 space-y-2 rounded-lg bg-white/95 p-3 text-xs shadow-sm">
      <div className="font-semibold uppercase tracking-wide text-slate-400">Layers</div>
      <LayerCheckbox label="Structure / Architecture" checked={layers.structure} onChange={() => toggle("structure")} dotColor="#a8a29e" />
      <LayerCheckbox label="Electrical Network" checked={layers.electrical} onChange={() => toggle("electrical")} dotColor={ELECTRICAL_COLOR} />
      <LayerCheckbox label="Hydrosanitary Network" checked={layers.hydro} onChange={() => toggle("hydro")} dotColor={HYDRO_COLOR} />
      <button
        onClick={() => setLayers({ ...layers, xray: !layers.xray })}
        className={`mt-1 w-full rounded-md px-2 py-1.5 text-left font-medium transition-colors ${
          layers.xray ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
        }`}
      >
        {layers.xray ? "X-Ray Mode: ON" : "X-Ray Mode: OFF"}
      </button>
      <button
        onClick={() => toggle("showroom")}
        className={`w-full rounded-md px-2 py-1.5 text-left font-medium transition-colors ${
          layers.showroom ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
        }`}
      >
        {layers.showroom ? "Modo Showroom: ON" : "Modo Showroom: OFF"}
      </button>
      {showroomSuppressed && <p className="text-[10px] leading-tight text-slate-400">Oculto mientras una capa técnica (MEP o X-Ray) esté activa.</p>}
    </div>
  );
}

function LayerCheckbox({ label, checked, onChange, dotColor }: { label: string; checked: boolean; onChange: () => void; dotColor: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-slate-600">
      <input type="checkbox" checked={checked} onChange={onChange} className="h-3.5 w-3.5" />
      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: dotColor }} />
      {label}
    </label>
  );
}

export interface UnitInteriorData {
  unitId: string;
  unitName: string;
  rooms: RoomView[];
  finish: FinishSelection;
}

export function TwinScene({
  towers,
  mepSegmentsByTower,
  month,
  selectedTowerId,
  selectedFloorId,
  selectedElementId,
  selectedMepId,
  selectedRoomId,
  unitInterior,
}: {
  towers: TwinTowerModel[];
  mepSegmentsByTower: Record<string, MepSegmentView[]>;
  month: number;
  selectedTowerId?: string;
  selectedFloorId?: string;
  selectedElementId?: string;
  selectedMepId?: string;
  selectedRoomId?: string;
  /** Non-null when the selected element is a UNIT — swaps the whole scene to the cutaway interior view. */
  unitInterior?: UnitInteriorData | null;
}) {
  const [layers, setLayers] = useState<LayerState>({ structure: true, electrical: true, hydro: true, xray: false, showroom: false });
  const { factorRef: explodeFactorRef, factor: explodeFactor, setFactor: setExplodeFactor } = useExplodedView(0);
  const [cinematic, setCinematic] = useState<{ playing: boolean; progress: number }>({ playing: false, progress: 0 });
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const lastProgressRef = useRef(0);
  const recorder = useSceneRecorder();
  const recordingLabel = useRecordingFormatLabel();
  const siteOnly = month === 0;
  const delivered = month >= PROJECT_COMPLETION_MONTH;
  const towerXs = towers.map((_, i) => (i - (towers.length - 1) / 2) * TOWER_SPACING);
  const showroomActive = layers.showroom && !layers.electrical && !layers.hydro && !layers.xray;

  function handleStartRecording() {
    const canvas = canvasElRef.current;
    if (!canvas) return;
    lastProgressRef.current = 0;
    recorder.start(canvas, "torres-meridiano-promocional");
    setCinematic({ playing: true, progress: 0 });
  }

  function handleCancelRecording() {
    recorder.cancel();
    explodeFactorRef.current = 0;
    setExplodeFactor(0);
    setCinematic({ playing: false, progress: 0 });
  }

  function handleCinematicFinished() {
    recorder.finish();
    setExplodeFactor(explodeFactorRef.current);
    setCinematic({ playing: false, progress: 0 });
  }

  if (unitInterior) {
    return (
      <UnitInteriorView
        key={unitInterior.unitId}
        unitId={unitInterior.unitId}
        unitName={unitInterior.unitName}
        rooms={unitInterior.rooms}
        initialFinish={unitInterior.finish}
        selectedRoomId={selectedRoomId}
        showroomActive={layers.showroom}
        onToggleShowroom={() => setLayers({ ...layers, showroom: !layers.showroom })}
      />
    );
  }

  // Site dressing (trees, parked cars, entrance furniture, plaza figures) mirrors the ground
  // features SiteLandscaping draws — same lawn/road/walkway positions — so it only ever appears
  // once the site is actually landscaped.
  const siteTrees: [number, number, number][] = [];
  const siteCars: ShowroomCar[] = [];
  const siteFurniture: [number, number, number][] = [];
  const plazaPeople: ShowroomPerson[] = [];
  const CAR_COLORS = ["#b91c1c", "#1e3a8a", "#78716c", "#166534"];
  if (delivered && showroomActive) {
    towerXs.forEach((x, i) => {
      for (const [ox, oz] of [
        [-1.2, 1.9],
        [1.2, 1.9],
        [-1.2, 3.5],
        [1.2, 3.5],
      ]) {
        siteTrees.push([x + ox, -0.52, oz]);
      }
      for (const [ox, oz] of [
        [-1.2, -1.9],
        [1.2, -1.9],
        [-1.2, -3.5],
        [1.2, -3.5],
      ]) {
        siteTrees.push([x + ox, -0.52, oz]);
      }
      siteFurniture.push([x + 0.7, -0.53, 1.0]);
      siteCars.push({ position: [x + ((stableHash(`car${i}`) % 5) - 2) * 0.08, -0.53, -0.2], rotationY: 0, color: CAR_COLORS[i % CAR_COLORS.length] });
      plazaPeople.push({ position: [x - 0.6, -0.53, 1.1], scale: 0.28, colorIdx: stableHash(`plaza${i}`) });
    });
  }

  // Cinematic promo path: (1) a wide aerial orbit sweeping around the whole site,
  // (2) a smooth approach into the hero tower's facade/entrance, (3) an orbit around
  // the structure while it explodes into its engineering cutaway — a self-contained
  // stand-in for "going inside", since this canvas can't hand off recording to the
  // separate unit-interior canvas without a jarring cut.
  const siteMinX = Math.min(...towerXs, 0);
  const siteMaxX = Math.max(...towerXs, 0);
  const siteSpan = Math.max(siteMaxX - siteMinX, 4);
  const siteCenterX = (siteMinX + siteMaxX) / 2;
  const heroX = towerXs[0] ?? 0;
  const promoWaypoints: CameraWaypoint[] = [
    { t: 0, position: [siteCenterX - siteSpan * 0.9, 15, siteSpan * 1.1 + 11], lookAt: [siteCenterX, 3, 0] },
    { t: 0.16, position: [siteCenterX, 17, siteSpan * 1.35 + 13], lookAt: [siteCenterX, 3, 0] },
    { t: 0.32, position: [siteCenterX + siteSpan * 0.9, 14, siteSpan * 0.9 + 10], lookAt: [siteCenterX, 3, 0] },
    { t: 0.48, position: [heroX + 3.2, 5, 7], lookAt: [heroX, 3, 1] },
    { t: 0.64, position: [heroX + 1.3, 3, 3.4], lookAt: [heroX, 2.4, 0.4] },
    { t: 0.8, position: [heroX + 4.5, 3.6, 4.5], lookAt: [heroX, 3, 0] },
    { t: 1, position: [heroX + 6.5, 5, 6.5], lookAt: [heroX, 3.4, 0] },
  ];

  function handlePromoProgress(t: number) {
    const explodeStart = 0.62;
    explodeFactorRef.current = t < explodeStart ? 0 : Math.min(1, (t - explodeStart) / (1 - explodeStart));
    // Throttled to ~10 updates/sec — plenty smooth for a progress bar, and far cheaper
    // than re-rendering the parent (and re-diffing the whole tower) 60x/sec.
    if (Math.abs(t - lastProgressRef.current) < 0.02 && t < 1) return;
    lastProgressRef.current = t;
    setCinematic((c) => (c.playing ? { ...c, progress: t } : c));
  }

  return (
    <>
      <Canvas ref={canvasElRef} frameloop="always">
        <color attach="background" args={["#eef1f5"]} />
        <ambientLight intensity={0.7} color="#fff8f0" />
        <directionalLight position={[10, 15, 8]} intensity={0.95} color="#fff1e0" />
        <directionalLight position={[-8, 6, -6]} intensity={0.3} color="#e0f2fe" />
        <Environment resolution={128}>
          <Lightformer intensity={2} color="#ffedd5" position={[0, 8, 6]} scale={[10, 5, 1]} />
          <Lightformer intensity={0.6} color="#e0f2fe" position={[-8, 4, -6]} rotation={[0, Math.PI / 2, 0]} scale={[8, 8, 1]} />
          <Lightformer intensity={0.4} color="#ffffff" position={[0, -6, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[12, 12, 1]} />
        </Environment>
        <PerspectiveCamera makeDefault position={[8, 10, 13]} fov={42} />
        {/* Unmounted (not just disabled) while the cinematic path is playing — OrbitControls
            re-asserts camera.position from its own internal state every frame, which would
            otherwise fight the scripted path for control of the camera. */}
        {!cinematic.playing && <OrbitControls makeDefault minDistance={4} maxDistance={40} target={[0, 2.5, 0]} />}
        {cinematic.playing && (
          <CinematicCameraRig waypoints={promoWaypoints} duration={10} playing onProgress={handlePromoProgress} onFinished={handleCinematicFinished} />
        )}
        {siteOnly
          ? towers.map((t, i) => (
              <SitePit key={t.id} offsetX={towerXs[i]} mepSegments={mepSegmentsByTower[t.id] ?? []} layers={layers} selectedMepId={selectedMepId} />
            ))
          : towers.map((t, i) => (
              <TowerMesh
                key={t.id}
                tower={t}
                mepSegments={mepSegmentsByTower[t.id] ?? []}
                offsetX={towerXs[i]}
                layers={layers}
                showroomActive={showroomActive}
                explodeFactorRef={explodeFactorRef}
                selectedTowerId={selectedTowerId}
                selectedFloorId={selectedFloorId}
                selectedElementId={selectedElementId}
                selectedMepId={selectedMepId}
              />
            ))}
        {delivered && <SiteLandscaping towerXs={towerXs} />}
        {delivered && showroomActive && (
          <>
            <TreeCluster positions={siteTrees} />
            <CarCluster cars={siteCars} />
            <StreetFurnitureCluster positions={siteFurniture} />
            <PeopleCluster people={plazaPeople} />
          </>
        )}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.55, 0]}>
          <planeGeometry args={[20, 14]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <ContactShadows position={[0, -0.549, 0]} opacity={0.35} scale={22} blur={2.2} far={5} />
      </Canvas>
      <LayerControls layers={layers} setLayers={setLayers} />
      {!siteOnly && (
        <CinematicToolsPanel
          className="absolute bottom-4 right-4 w-64"
          explodeFactor={explodeFactor}
          onExplodeChange={(v) => setExplodeFactor(v)}
          isPlaying={cinematic.playing}
          progress={cinematic.progress}
          recordingLabel={recordingLabel}
          onStartRecording={handleStartRecording}
          onCancelRecording={handleCancelRecording}
        />
      )}
    </>
  );
}
