"use client";

import { memo, Suspense, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import * as THREE from "three";
import { Canvas, useLoader, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, OrthographicCamera, ContactShadows, Text, useCursor, useGLTF } from "@react-three/drei";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import { OBJLoader, FBXLoader, type OrbitControls as OrbitControlsImpl } from "three-stdlib";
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
import { ControlSidebar, SidebarSection } from "./ControlSidebar";
import { AI3DBridge } from "./AI3DBridge";
import { PbrShowcaseViewer } from "./PbrShowcaseViewer";
import { SceneEnvironment } from "./SceneEnvironment";
import { LIGHTING_MOODS, LIGHTING_RIGS, TYPOLOGIES, type LightingMood, type TypologyId, type SceneAction } from "./scene-presets";

const FLOOR_HEIGHT = 0.5;
const CELL_SIZE = 0.7;
const CELL_GAP = 0.15;
const FOUNDATION_HEIGHT = 0.35;
const TOWER_SPACING = 4.2;

/**
 * Stable array reference (module scope, never recreated) for the default
 * camera's initial position. drei's <PerspectiveCamera> re-applies its
 * `position` prop to the camera whenever that prop's reference changes —
 * an inline `[8, 10, 13]` literal is a NEW array every render, so every
 * state update in TwinScene (e.g. the cinematic recorder's own progress
 * updates) was silently resetting the camera back to this spot the instant
 * a scripted flight finished and stopped correcting it every frame. A
 * stable reference makes the effect fire once, on mount, as intended.
 */
const INITIAL_CAMERA_POSITION: [number, number, number] = [8, 10, 13];
const FREE_ORBIT_TARGET: [number, number, number] = [0, 2.5, 0];
/** Equal x/y/z offset — the classic "45°/45°" architectural-model isometric angle for the Dollhouse view toggle. */
const ISO_CAMERA_POSITION: [number, number, number] = [26, 26, 26];
const ISO_ZOOM = 24;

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
/** Subtle hover glow — distinct from the amber "selected" tint so hovering never reads as already-clicked. */
const HOVER_TINT = "#7dd3fc";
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
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !!onClick);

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
      <mesh
        position={position}
        onClick={onClick}
        onPointerOver={
          onClick
            ? (e) => {
                e.stopPropagation();
                setHovered(true);
              }
            : undefined
        }
        onPointerOut={
          onClick
            ? (e) => {
                e.stopPropagation();
                setHovered(false);
              }
            : undefined
        }
      >
        <boxGeometry args={args} />
        <meshStandardMaterial
          color={isCompleted ? facadeColor : CONCRETE_COLOR}
          roughness={isCompleted ? (brickVariant ? 0.85 : 0.5) : 0.95}
          metalness={0}
          emissive={highlighted ? SELECTED_TINT : isDelayed ? DELAYED_TINT : hovered ? HOVER_TINT : "#000000"}
          emissiveIntensity={highlighted ? 0.6 : isDelayed ? 0.3 : hovered ? 0.4 : 0}
          transparent={xray}
          opacity={xray ? 0.15 : 1}
          depthWrite={!xray}
        />
      </mesh>
      {isCompleted && (
        <>
          {/* Real curtain-wall grid — a 2x3 array of individually-framed glass panes (real PBR
              transmission + ior, so each pane genuinely refracts the environment behind it)
              divided by dark aluminum mullions, instead of one big undivided window plane. This
              is the single biggest reason the old facade read as a colored box instead of a real
              building: a real curtain wall is never one uncut sheet of glass. */}
          <group position={[position[0], position[1] + args[1] * 0.12, position[2] + args[2] / 2 + 0.005]}>
            {(() => {
              const cols = 2;
              const rows = 3;
              const gridW = args[0] * 0.6;
              const gridH = args[1] * 0.48;
              const paneGap = 0.012;
              const paneW = (gridW - (cols - 1) * paneGap) / cols;
              const paneH = (gridH - (rows - 1) * paneGap) / rows;
              const panes: ReactNode[] = [];
              for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                  const px = -gridW / 2 + paneW / 2 + c * (paneW + paneGap);
                  const py = gridH / 2 - paneH / 2 - r * (paneH + paneGap);
                  panes.push(
                    <mesh key={`${r}-${c}`} position={[px, py, 0]}>
                      <planeGeometry args={[paneW, paneH]} />
                      <meshPhysicalMaterial
                        color={WINDOW_COLOR}
                        emissive={WINDOW_COLOR}
                        emissiveIntensity={0.1}
                        roughness={0.04}
                        metalness={0}
                        transmission={xray ? 0 : 0.85}
                        thickness={0.05}
                        ior={1.5}
                        transparent
                        opacity={xray ? 0.15 : 0.65}
                        depthWrite={!xray}
                      />
                    </mesh>
                  );
                }
              }
              return (
                <>
                  {panes}
                  {/* Aluminum mullion frame around the whole grid — a thin dark border reads as a real frame edge. */}
                  <mesh position={[0, 0, -0.002]}>
                    <planeGeometry args={[gridW + 0.03, gridH + 0.03]} />
                    <meshStandardMaterial color={RAILING_COLOR} roughness={0.35} metalness={0.7} transparent={xray} opacity={xray ? 0.12 : 1} depthWrite={!xray} />
                  </mesh>
                </>
              );
            })()}
          </group>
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
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && !!onClick);

  if (status === "NOT_STARTED") {
    return (
      <mesh position={position}>
        <boxGeometry args={args} />
        <meshBasicMaterial color={color} wireframe transparent opacity={0.3} depthWrite={false} />
      </mesh>
    );
  }
  return (
    <mesh
      position={position}
      onClick={onClick}
      onPointerOver={
        onClick
          ? (e) => {
              e.stopPropagation();
              setHovered(true);
            }
          : undefined
      }
      onPointerOut={
        onClick
          ? (e) => {
              e.stopPropagation();
              setHovered(false);
            }
          : undefined
      }
    >
      <boxGeometry args={args} />
      <meshStandardMaterial
        color={color}
        roughness={0.35}
        metalness={0.4}
        emissive={highlighted ? SELECTED_TINT : hovered ? HOVER_TINT : "#000000"}
        emissiveIntensity={highlighted ? 0.6 : hovered ? 0.5 : 0}
      />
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

/**
 * Scales and centers an arbitrary imported model (the architect's own
 * export, at whatever real-world scale/origin it was authored in) so its
 * height matches this tower's abstract height and it sits on the ground —
 * mutates the loaded object's own transform directly rather than wrapping
 * it, since `<primitive object={object}>` just renders whatever transform
 * the object currently has.
 */
function useAutoFitToHeight(object: THREE.Object3D, targetHeight: number) {
  useEffect(() => {
    const box = new THREE.Box3().setFromObject(object);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    // Clamped, not just guarded against zero: a real architect export's Y-extent should be
    // sane, but a stray/degenerate file (near-zero height, or one authored in an unexpected
    // unit system) could otherwise produce a runaway scale. Clamping trades perfect height
    // matching for "never renders absurdly", the right tradeoff for a file we don't control
    // the authoring of.
    const rawScale = size.y > 0.0001 ? targetHeight / size.y : 1;
    const scale = Number.isFinite(rawScale) ? Math.min(Math.max(rawScale, 0.02), 50) : 1;
    object.scale.setScalar(scale);
    object.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  }, [object, targetHeight]);
}

function GltfDesignBody({ url, targetHeight }: { url: string; targetHeight: number }) {
  const { scene } = useGLTF(url);
  useAutoFitToHeight(scene, targetHeight);
  return <primitive object={scene} />;
}
function ObjDesignBody({ url, targetHeight }: { url: string; targetHeight: number }) {
  const obj = useLoader(OBJLoader, url);
  useAutoFitToHeight(obj, targetHeight);
  return <primitive object={obj} />;
}
function FbxDesignBody({ url, targetHeight }: { url: string; targetHeight: number }) {
  const obj = useLoader(FBXLoader, url);
  useAutoFitToHeight(obj, targetHeight);
  return <primitive object={obj} />;
}

/**
 * The real, uploaded architect design (or a processed drone/photogrammetry
 * mesh) for a tower — an actual GLB/OBJ/FBX file a person handed us,
 * rendered alongside the abstract progress-tracking tower rather than
 * replacing it, so this stays additive: turning it on never costs the
 * construction-progress view anything. Auto-fit handles the fact that a
 * real export can be at any scale/origin; we can't assume it was authored
 * in this scene's abstract unit system.
 */
function RealDesignModel({ url, extension, targetHeight, position, label }: { url: string; extension: string; targetHeight: number; position: [number, number, number]; label: string }) {
  return (
    <group position={position}>
      <Suspense fallback={null}>
        {extension === "obj" ? (
          <ObjDesignBody url={url} targetHeight={targetHeight} />
        ) : extension === "fbx" ? (
          <FbxDesignBody url={url} targetHeight={targetHeight} />
        ) : (
          <GltfDesignBody url={url} targetHeight={targetHeight} />
        )}
      </Suspense>
      <Text position={[0, targetHeight + 0.55, 0]} fontSize={0.24} color="#7c3aed" anchorX="center" anchorY="bottom">
        {`Diseño real — ${label}`}
      </Text>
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

/** A real, procedural amenity area — deck, pool, coping, and a couple of loungers — the destination for the "Zonas Comunes / Piscina" cinematic view. Purely decorative site dressing, same category as the trees/benches above. */
function PoolArea({ centerX, z }: { centerX: number; z: number }) {
  return (
    <group position={[centerX, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.51, 0]}>
        <planeGeometry args={[6.4, 4.4]} />
        <meshStandardMaterial color="#e7e1d3" roughness={0.9} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.485, 0]}>
        <planeGeometry args={[4.4, 2.6]} />
        <meshPhysicalMaterial color="#2596be" roughness={0.06} metalness={0.05} transparent opacity={0.88} transmission={0.25} />
      </mesh>
      <mesh position={[0, -0.47, 1.35]}>
        <boxGeometry args={[4.6, 0.05, 0.15]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.47, -1.35]}>
        <boxGeometry args={[4.6, 0.05, 0.15]} />
        <meshStandardMaterial color="#f1f5f9" roughness={0.6} />
      </mesh>
      {[-1.6, -0.9].map((x) => (
        <group key={x} position={[x, -0.47, 1.8]}>
          <mesh position={[0, 0.05, 0]} rotation={[0.35, 0, 0]}>
            <boxGeometry args={[0.5, 0.04, 1.2]} />
            <meshStandardMaterial color="#38bdf8" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.02, -0.55]}>
            <boxGeometry args={[0.5, 0.08, 0.1]} />
            <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Once every tower is actually complete (verified against the schedule
 * engine — see PROJECT_COMPLETION_MONTH), the bare construction ground plane
 * is dressed up as a delivered residential community: a perimeter fence
 * with a gated vehicle entrance, a central access road connecting the
 * towers, a walkway to each entrance, green space around each building, and
 * a shared pool/common area.
 */
function SiteLandscaping({ towerXs }: { towerXs: number[] }) {
  const spanWidth = Math.max(...towerXs) - Math.min(...towerXs) + 3.4;
  const minX = Math.min(...towerXs) - 2.4;
  const maxX = Math.max(...towerXs) + 2.4;
  const minZ = -3.6;
  const poolZ = 6.5;
  const maxZ = poolZ + 3;
  const gateHalfWidth = 1.1;
  const centerX = (minX + maxX) / 2;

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

      <PoolArea centerX={centerX} z={poolZ} />

      {/* Perimeter fence with a gated vehicle entrance aligned with the access road */}
      <FenceRun position={[(minX + maxX) / 2, 0, maxZ]} length={maxX - minX} alongX />
      <FenceRun position={[minX, 0, (minZ + maxZ) / 2]} length={maxZ - minZ} alongX={false} />
      <FenceRun position={[maxX, 0, (minZ + maxZ) / 2]} length={maxZ - minZ} alongX={false} />
      <FenceRun position={[(minX + -gateHalfWidth) / 2, 0, minZ]} length={-gateHalfWidth - minX} alongX />
      <FenceRun position={[(gateHalfWidth + maxX) / 2, 0, minZ]} length={maxX - gateHalfWidth} alongX />
    </group>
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

/** Ingeniería / MEP tab content — technical layers, X-Ray, the month/4D scrubber, and the exploded-view slider. */
function EngineeringTab({
  layers,
  setLayers,
  month,
  onMonthChange,
  explodeFactor,
  onExplodeChange,
  explodeDisabled,
}: {
  layers: LayerState;
  setLayers: (l: LayerState) => void;
  month: number;
  onMonthChange: (m: number) => void;
  explodeFactor: number;
  onExplodeChange: (v: number) => void;
  explodeDisabled: boolean;
}) {
  const toggle = (key: keyof LayerState) => setLayers({ ...layers, [key]: !layers[key] });
  const showroomSuppressed = layers.showroom && (layers.electrical || layers.hydro || layers.xray);
  return (
    <>
      <SidebarSection title="Capas Técnicas">
        <div className="space-y-2 text-xs">
          <LayerCheckbox label="Structure / Architecture" checked={layers.structure} onChange={() => toggle("structure")} dotColor="#a8a29e" />
          <LayerCheckbox label="Electrical Network" checked={layers.electrical} onChange={() => toggle("electrical")} dotColor={ELECTRICAL_COLOR} />
          <LayerCheckbox label="Hydrosanitary Network" checked={layers.hydro} onChange={() => toggle("hydro")} dotColor={HYDRO_COLOR} />
        </div>
        <button
          onClick={() => setLayers({ ...layers, xray: !layers.xray })}
          className={`mt-2 w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors ${
            layers.xray ? "bg-violet-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          {layers.xray ? "X-Ray Mode: ON" : "X-Ray Mode: OFF"}
        </button>
      </SidebarSection>

      <SidebarSection title="Cronograma 4D">
        <div className="flex items-center justify-between text-xs">
          <button
            onClick={() => onMonthChange(Math.max(0, month - 1))}
            disabled={month <= 0}
            className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-200 disabled:opacity-40"
          >
            ‹ Mes
          </button>
          <span className="font-semibold text-slate-700">Mes {month}</span>
          <button
            onClick={() => onMonthChange(month + 1)}
            className="rounded-md bg-slate-100 px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-200"
          >
            Mes ›
          </button>
        </div>
        <p className="mt-1 text-[10px] text-slate-400">La barra superior también controla el mes — este es un atajo.</p>
      </SidebarSection>

      <SidebarSection title="Despiece de Estructura">
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={explodeFactor}
          disabled={explodeDisabled}
          onChange={(e) => onExplodeChange(parseFloat(e.target.value))}
          className="w-full accent-indigo-600 disabled:opacity-40"
        />
        <div className="text-[10px] text-slate-400">{Math.round(explodeFactor * 100)}% explosión</div>
      </SidebarSection>

      {showroomSuppressed && (
        <p className="text-[10px] leading-tight text-slate-400">Modo Showroom oculto mientras una capa técnica (MEP o X-Ray) esté activa.</p>
      )}
    </>
  );
}

/** Comercial / Ventas tab content — typology navigation, ambience, cinematic views, and the promo video exporter. */
function CommercialTab({
  onSelectTypology,
  lightingMood,
  onLightingChange,
  showroomActive,
  onToggleShowroom,
  onSelectView,
  viewDisabled,
  isometric,
  onToggleIsometric,
  flightActive,
  isPlaying,
  progress,
  recordingLabel,
  onStartRecording,
  onCancelRecording,
}: {
  onSelectTypology: (id: TypologyId) => void;
  lightingMood: LightingMood;
  onLightingChange: (m: LightingMood) => void;
  showroomActive: boolean;
  onToggleShowroom: () => void;
  onSelectView: (v: "facade" | "pool") => void;
  viewDisabled: boolean;
  isometric: boolean;
  onToggleIsometric: () => void;
  /** True while a scripted camera flight is playing — blocks turning isometric ON (but never blocks turning it back OFF). */
  flightActive: boolean;
  isPlaying: boolean;
  progress: number;
  recordingLabel: string;
  onStartRecording: () => void;
  onCancelRecording: () => void;
}) {
  return (
    <>
      <SidebarSection title="Selección de Tipología">
        <div className="space-y-1.5">
          {TYPOLOGIES.map((t) => (
            <button
              key={t.id}
              onClick={() => onSelectTypology(t.id)}
              disabled={viewDisabled}
              className="w-full rounded-md bg-slate-100 px-2.5 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-40"
            >
              {t.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[10px] leading-tight text-slate-400">
          Vista ilustrativa — hoy todas las unidades comparten la misma distribución real en la base de datos.
        </p>
      </SidebarSection>

      <SidebarSection title="Configuración de Iluminación">
        <div className="flex gap-1.5">
          {LIGHTING_MOODS.map((m) => (
            <button
              key={m}
              onClick={() => onLightingChange(m)}
              className={`flex-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                lightingMood === m ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </SidebarSection>

      <SidebarSection title="Ambientación Comercial">
        <button
          onClick={onToggleShowroom}
          className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors ${
            showroomActive ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          {showroomActive ? "Modo Showroom: ON" : "Modo Showroom: OFF"}
        </button>
      </SidebarSection>

      <SidebarSection title="Vistas Cinematográficas">
        <button
          onClick={onToggleIsometric}
          disabled={flightActive && !isometric}
          className={`mb-1.5 w-full rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors disabled:opacity-40 ${
            isometric ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
          }`}
        >
          {isometric ? "Vista Isométrica (Dollhouse): ON" : "Vista Isométrica (Dollhouse): OFF"}
        </button>
        <div className="space-y-1.5">
          <button
            onClick={() => onSelectView("facade")}
            disabled={viewDisabled}
            className="w-full rounded-md bg-slate-100 px-2.5 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-40"
          >
            Vista Fachada / Exterior
          </button>
          <button
            onClick={() => onSelectView("pool")}
            disabled={viewDisabled}
            className="w-full rounded-md bg-slate-100 px-2.5 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-40"
          >
            Zonas Comunes / Piscina
          </button>
          <button
            onClick={() => onSelectTypology("B")}
            disabled={viewDisabled}
            className="w-full rounded-md bg-slate-100 px-2.5 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200 disabled:opacity-40"
          >
            Apartamento Interior / Dollhouse
          </button>
        </div>
      </SidebarSection>

      <SidebarSection title="Video Promocional">
        {!isPlaying ? (
          <button
            onClick={onStartRecording}
            className="w-full rounded-md bg-indigo-600 px-2 py-1.5 text-left text-xs font-medium text-white transition-colors hover:bg-indigo-700"
          >
            Generar Video Promocional ({recordingLabel})
          </button>
        ) : (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <button onClick={onCancelRecording} className="w-full rounded-md bg-red-600 px-2 py-1.5 text-left text-xs font-medium text-white transition-colors hover:bg-red-700">
              Cancelar Grabación
            </button>
          </div>
        )}
      </SidebarSection>

      <SidebarSection title="Vista de Referencia PBR (Demo)">
        <PbrShowcaseViewer lightingMood={lightingMood} />
      </SidebarSection>
    </>
  );
}

export interface UnitInteriorData {
  unitId: string;
  unitName: string;
  rooms: RoomView[];
  finish: FinishSelection;
}

/** A COMPLETED unit to fly to for the typology preview / interior view preset — real records, just not yet differentiated by real bedroom count (see scene-presets.ts). */
interface RepresentativeUnit {
  towerId: string;
  towerIndex: number;
  floorId: string;
  elementId: string;
}

function findRepresentativeUnits(towers: TwinTowerModel[], count: number): RepresentativeUnit[] {
  const found: RepresentativeUnit[] = [];
  for (let towerIndex = 0; towerIndex < towers.length; towerIndex++) {
    const tower = towers[towerIndex];
    for (const floor of tower.floors) {
      for (const cell of floor.cells) {
        if (cell.status === "COMPLETED") {
          found.push({ towerId: tower.id, towerIndex, floorId: floor.id, elementId: cell.id });
          if (found.length >= count) return found;
        }
      }
    }
  }
  return found;
}

type FlightKind = "promo" | "facade" | "pool" | "typology";
interface Flight {
  kind: FlightKind;
  waypoints: CameraWaypoint[];
  duration: number;
  target?: RepresentativeUnit;
}

export interface RealDesignAsset {
  id: string;
  filePath: string;
  sourceFilename: string;
  relatedTowerId: string | null;
}

export function TwinScene({
  projectId,
  towers,
  mepSegmentsByTower,
  month,
  selectedTowerId,
  selectedFloorId,
  selectedElementId,
  selectedMepId,
  selectedRoomId,
  unitInterior,
  realDesignAssets,
}: {
  projectId: string;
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
  /** Real, uploaded architect/drone-photogrammetry models (see the "Diseños y Levantamientos" page) flagged to overlay in this view — see RealDesignModel. */
  realDesignAssets?: RealDesignAsset[];
}) {
  const select = useSelect();
  const [layers, setLayers] = useState<LayerState>({ structure: true, electrical: true, hydro: true, xray: false, showroom: false });
  const [lightingMood, setLightingMood] = useState<LightingMood>(LIGHTING_MOODS[0]);
  const { factorRef: explodeFactorRef, factor: explodeFactor, setFactor: setExplodeFactor } = useExplodedView(0);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [progress, setProgress] = useState(0);
  // Isometric "Dollhouse" mode and the scripted camera flights are mutually exclusive: flights
  // lerp a PerspectiveCamera's position/FOV framing, which doesn't apply to an orthographic
  // camera's zoom-based framing. Toggling one is disabled while the other is active.
  const [isometric, setIsometric] = useState(false);
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const lastProgressRef = useRef(0);
  const recorder = useSceneRecorder();
  const recordingLabel = useRecordingFormatLabel();
  const siteOnly = month === 0;
  const delivered = month >= PROJECT_COMPLETION_MONTH;
  const towerXs = towers.map((_, i) => (i - (towers.length - 1) / 2) * TOWER_SPACING);
  const showroomActive = layers.showroom && !layers.electrical && !layers.hydro && !layers.xray;
  const hasRealDesignOverlay = !siteOnly && !!realDesignAssets?.some((a) => towers.some((t) => t.id === a.relatedTowerId));
  const rig = LIGHTING_RIGS[lightingMood];

  function handleStartRecording() {
    const canvas = canvasElRef.current;
    if (!canvas) return;
    lastProgressRef.current = 0;
    recorder.start(canvas, "torres-meridiano-promocional");
    setFlight({ kind: "promo", waypoints: promoWaypoints, duration: 10 });
    setProgress(0);
  }

  function handleCancelRecording() {
    recorder.cancel();
    explodeFactorRef.current = 0;
    setExplodeFactor(0);
    setFlight(null);
    setProgress(0);
  }

  function handleFlightProgress(t: number) {
    if (flight?.kind === "promo") {
      const explodeStart = 0.62;
      explodeFactorRef.current = t < explodeStart ? 0 : Math.min(1, (t - explodeStart) / (1 - explodeStart));
    }
    // Throttled to ~10 updates/sec — plenty smooth for a progress bar, and far cheaper
    // than re-rendering the parent (and re-diffing the whole tower) 60x/sec.
    if (Math.abs(t - lastProgressRef.current) < 0.02 && t < 1) return;
    lastProgressRef.current = t;
    setProgress(t);
  }

  function handleFlightFinished() {
    if (flight?.kind === "promo") {
      recorder.finish();
      setExplodeFactor(explodeFactorRef.current);
    }
    if (flight?.kind === "typology" && flight.target) {
      select({ tower: flight.target.towerId, floor: flight.target.floorId, element: flight.target.elementId, mep: undefined, room: undefined });
    }
    // OrbitControls stays mounted (just disabled) through the flight so it never fights the
    // scripted path, but its internal target/spherical state is otherwise frozen wherever it
    // was before the flight started. Explicitly re-sync it to the rig's actual final aim point
    // before handing control back — otherwise the very next orbit-control update snaps the
    // camera back toward that stale pre-flight framing.
    const lastWaypoint = flight?.waypoints[flight.waypoints.length - 1];
    if (orbitRef.current && lastWaypoint) {
      orbitRef.current.target.set(...lastWaypoint.lookAt);
      orbitRef.current.update();
    }
    setFlight(null);
    setProgress(0);
  }

  function handleSelectView(view: "facade" | "pool") {
    if (flight) return;
    const siteMinX = Math.min(...towerXs, 0);
    const siteMaxX = Math.max(...towerXs, 0);
    const siteCenterX = (siteMinX + siteMaxX) / 2;
    const from: CameraWaypoint = { t: 0, position: [8, 10, 13], lookAt: [siteCenterX, 2.5, 0] };
    const to: CameraWaypoint =
      view === "facade"
        ? { t: 1, position: [siteCenterX + 3, 6, 12], lookAt: [siteCenterX, 3, 0] }
        : { t: 1, position: [siteCenterX + 1, 3.2, 12.5], lookAt: [siteCenterX, 0.2, 6.5] };
    setFlight({ kind: view, waypoints: [from, to], duration: 2.5 });
  }

  function handleSelectTypology(id: TypologyId) {
    if (flight) return;
    const idx = TYPOLOGIES.findIndex((t) => t.id === id);
    const units = findRepresentativeUnits(towers, TYPOLOGIES.length);
    const target = units[idx] ?? units[0];
    if (!target) return;
    const heroX = towerXs[target.towerIndex] ?? 0;
    const from: CameraWaypoint = { t: 0, position: [8, 10, 13], lookAt: [heroX, 3, 0] };
    const to: CameraWaypoint = { t: 1, position: [heroX + 1.6, 3.4, 4], lookAt: [heroX, 2.6, 0.5] };
    setFlight({ kind: "typology", waypoints: [from, to], duration: 2, target });
  }

  const representativeUnitsExist = findRepresentativeUnits(towers, 1).length > 0;

  // Human-readable label for whatever is currently selected — shown in the AI Copilot Bridge
  // so "the active context" is explicit, not implicit. Resolved from the same `towers`/
  // `mepSegmentsByTower` data already on hand, no extra query needed. Priority mirrors the
  // side panel's own priority in twin/page.tsx (element > floor > tower), plus MEP segments.
  function resolveSelectionLabel(): string | undefined {
    if (selectedElementId) {
      for (const tower of towers) {
        if (tower.foundation?.id === selectedElementId) return `${tower.foundation.name} (${tower.name})`;
        if (tower.core?.id === selectedElementId) return `${tower.core.name} (${tower.name})`;
        for (const floor of tower.floors) {
          const cell = floor.cells.find((c) => c.id === selectedElementId);
          if (cell) return `${cell.name} — ${tower.name} / ${floor.name}`;
        }
      }
    }
    if (selectedMepId) {
      for (const segs of Object.values(mepSegmentsByTower)) {
        const seg = segs.find((s) => s.id === selectedMepId);
        if (seg) return `${seg.name} (${seg.towerName}${seg.floorName ? ` / ${seg.floorName}` : ""})`;
      }
    }
    if (selectedFloorId) {
      for (const tower of towers) {
        const floor = tower.floors.find((f) => f.id === selectedFloorId);
        if (floor) return `${tower.name} / ${floor.name}`;
      }
    }
    if (selectedTowerId) {
      return towers.find((t) => t.id === selectedTowerId)?.name;
    }
    return undefined;
  }
  const selectionLabel = resolveSelectionLabel();

  /** Applies structured actions from the AI Copilot Bridge to this scene's own local state — the same setters the manual sidebar controls use. Floor/wall/cabinetry actions are filtered out upstream (AI3DBridge, mode="exterior") since there's no single unit's finish selection to change here. */
  function handleAIActions(actions: SceneAction[]) {
    for (const action of actions) {
      switch (action.kind) {
        case "lighting":
          setLightingMood(action.value);
          break;
        case "view":
          if (action.value === "facade" || action.value === "pool") handleSelectView(action.value);
          else handleSelectTypology("B");
          break;
        case "layer":
          setLayers((l) => ({ ...l, [action.layer]: action.enabled }));
          break;
        case "xray":
          setLayers((l) => ({ ...l, xray: action.enabled }));
          break;
        case "showroom":
          setLayers((l) => ({ ...l, showroom: action.enabled }));
          break;
      }
    }
  }

  if (unitInterior) {
    return (
      <UnitInteriorView
        key={unitInterior.unitId}
        projectId={projectId}
        month={month}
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

  return (
    <>
      <Canvas ref={canvasElRef} frameloop="always" gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}>
        <color attach="background" args={[rig.background]} />
        <ambientLight intensity={rig.ambientIntensity} color={rig.ambientColor} />
        <directionalLight position={[10, 15, 8]} intensity={rig.sunIntensity} color={rig.sunColor} />
        <directionalLight position={[-8, 6, -6]} intensity={rig.fillIntensity} color={rig.fillColor} />
        <SceneEnvironment />
        {/* Dollhouse/isometric mode swaps to an orthographic camera at the classic equal-x/y/z
            architectural-model angle — mutually exclusive with the scripted flights below, which
            lerp a perspective camera's position/FOV framing (meaningless for an ortho camera's
            zoom-based framing instead). */}
        {isometric ? (
          <OrthographicCamera makeDefault position={ISO_CAMERA_POSITION} zoom={ISO_ZOOM} near={0.1} far={200} />
        ) : (
          <PerspectiveCamera makeDefault position={INITIAL_CAMERA_POSITION} fov={42} />
        )}
        {/* Kept permanently mounted (never unmounted/reconstructed) so its internal target/spherical
            state survives across flights; only `enabled` toggles. Its own per-frame `.update()` call
            is skipped entirely while disabled — see the drei source — so it never fights the scripted
            path for control of the camera while a flight is playing. */}
        <OrbitControls
          ref={orbitRef}
          makeDefault
          enabled={!flight}
          minDistance={4}
          maxDistance={40}
          minZoom={8}
          maxZoom={60}
          target={FREE_ORBIT_TARGET}
        />
        {flight && (
          <CinematicCameraRig waypoints={flight.waypoints} duration={flight.duration} playing onProgress={handleFlightProgress} onFinished={handleFlightFinished} />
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
        {!siteOnly &&
          realDesignAssets?.map((asset) => {
            const towerIndex = towers.findIndex((t) => t.id === asset.relatedTowerId);
            if (towerIndex === -1) return null;
            const ext = asset.sourceFilename.split(".").pop()?.toLowerCase() ?? "";
            if (!["glb", "gltf", "obj", "fbx"].includes(ext)) return null;
            const tower = towers[towerIndex];
            return (
              <RealDesignModel
                key={asset.id}
                url={asset.filePath}
                extension={ext}
                targetHeight={tower.floorsCount * FLOOR_HEIGHT}
                position={[towerXs[towerIndex], 0, TOWER_SPACING * 1.6]}
                label={tower.name}
              />
            );
          })}
        {delivered && <SiteLandscaping towerXs={towerXs} />}
        {delivered && showroomActive && (
          <>
            <TreeCluster positions={siteTrees} />
            <CarCluster cars={siteCars} />
            <StreetFurnitureCluster positions={siteFurniture} />
            <PeopleCluster people={plazaPeople} />
          </>
        )}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.55, 3]}>
          <planeGeometry args={[26, 26]} />
          <meshStandardMaterial color="#e2e8f0" />
        </mesh>
        <ContactShadows position={[0, -0.549, 0]} opacity={0.65} scale={40} blur={1.5} far={8} />
        {/* Bloom on a high luminance threshold — only genuinely bright surfaces (glass catching
            direct sun, the amber selection highlight, a hover glow) get the soft glow that reads
            as a lit, high-end render; everything else is untouched so the whole scene doesn't
            wash out into a haze.
            Skipped entirely while a RealDesignModel overlay is present: `@react-three/postprocessing`'s
            EffectComposer here operates on whole-frame luminance, not a per-object selection, and an
            arbitrary uploaded model's own bright surfaces reliably blew the ENTIRE canvas out to white
            when this ran alongside it (reproduced live — not just theoretical) — no threshold tuning
            found a value that both let our own highlights glow and tolerated uncontrolled imported
            content. A real per-object selective-bloom pass (postprocessing's SelectiveBloomEffect,
            wiring refs for every highlighted mesh) would let both coexist, but is a larger change than
            this pass justified — disabling Bloom for the (rare, opt-in) overlay case is the honest
            tradeoff for now. */}
        {!hasRealDesignOverlay && (
          <EffectComposer multisampling={0}>
            <Bloom luminanceThreshold={0.65} luminanceSmoothing={0.25} intensity={0.55} mipmapBlur radius={0.6} />
          </EffectComposer>
        )}
      </Canvas>

      {!siteOnly && (
        <ControlSidebar
          comercial={
            <>
              <SidebarSection title="AI Copilot Bridge">
                <AI3DBridge projectId={projectId} month={month} onActions={handleAIActions} mode="exterior" selectionLabel={selectionLabel} />
              </SidebarSection>
              <CommercialTab
                onSelectTypology={handleSelectTypology}
                lightingMood={lightingMood}
                onLightingChange={setLightingMood}
                showroomActive={layers.showroom}
                onToggleShowroom={() => setLayers({ ...layers, showroom: !layers.showroom })}
                onSelectView={handleSelectView}
                viewDisabled={!!flight || !representativeUnitsExist || isometric}
                isometric={isometric}
                onToggleIsometric={() => setIsometric((v) => !v)}
                flightActive={!!flight}
                isPlaying={flight?.kind === "promo"}
                progress={progress}
                recordingLabel={recordingLabel}
                onStartRecording={handleStartRecording}
                onCancelRecording={handleCancelRecording}
              />
            </>
          }
          ingenieria={
            <EngineeringTab
              layers={layers}
              setLayers={setLayers}
              month={month}
              onMonthChange={(m) => select({ month: String(m) })}
              explodeFactor={explodeFactor}
              onExplodeChange={setExplodeFactor}
              explodeDisabled={!!flight}
            />
          }
        />
      )}
    </>
  );
}
