"use client";

import { useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Text, ContactShadows, useCursor } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import { useTwinSelect } from "./use-twin-select";
import type { RoomView, RoomType } from "@/lib/twin/rooms";
import type { FinishSelection } from "@/lib/twin/finish-selection";
import {
  WALL_COLOR_HEX,
  FLOOR_COLOR_HEX,
  CABINETRY_COLOR_HEX,
  WALL_MATERIAL_PROPS,
  FLOOR_MATERIAL_PROPS,
  CABINETRY_MATERIAL_PROPS,
} from "@/lib/twin/finish-colors";
import { InteriorPerson } from "./ShowroomDressing";
import { useExplodeOffset } from "./useExplodedView";
import { CinematicCameraRig, type CameraWaypoint } from "./useCinematicPath";
import { SceneEnvironment } from "./SceneEnvironment";
import { LIGHTING_RIGS, type LightingMood } from "./scene-presets";

const SELECTED_TINT = "#f59e0b";
/** Subtle hover glow — distinct from the amber "selected" tint, matching the exterior scene's hover treatment. */
const HOVER_TINT = "#7dd3fc";
const WALL_HEIGHT = 2.4;
/** Stable array reference (module scope) for OrbitControls' free-roam target — same fix as the exterior scene's INITIAL_CAMERA_POSITION: a fresh array literal every render can make drei re-apply the prop unnecessarily. */
const FREE_ORBIT_TARGET: [number, number, number] = [0, 0.8, 0];
const WALL_THICKNESS = 0.1;

const ROOM_CENTERS: Record<RoomType, [number, number]> = {
  LIVING_ROOM: [-2, 2],
  KITCHEN: [2, 2],
  BEDROOM: [-2, -2],
  BATHROOM: [2, -2],
};

const ROOM_LABELS: Record<RoomType, string> = {
  LIVING_ROOM: "Living Room",
  KITCHEN: "Kitchen",
  BEDROOM: "Master Bedroom",
  BATHROOM: "Bathroom",
};

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** The "smooth zoom" the brief asks for: dollies the camera in from a wide establishing shot to the resting close-up over ~0.7s, then hands off to OrbitControls. */
function CameraDollyIn({ onDone }: { onDone: () => void }) {
  const { camera } = useThree();
  const start = useRef(new THREE.Vector3(15, 16, 15));
  const end = useRef(new THREE.Vector3(6, 6.5, 6.5));
  const t = useRef(0);
  const finished = useRef(false);
  useFrame((_, delta) => {
    if (finished.current) return;
    t.current = Math.min(1, t.current + delta / 0.7);
    camera.position.lerpVectors(start.current, end.current, easeOutCubic(t.current));
    camera.lookAt(0, 0.8, 0);
    if (t.current >= 1) {
      finished.current = true;
      onDone();
    }
  });
  return null;
}

function Wall({
  position,
  size,
  color,
  roughness = 0.9,
  metalness = 0,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  roughness?: number;
  metalness?: number;
}) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

/** Wraps a piece (a wall, a room's furniture) in a group that separates outward along `direction` as the exploded-view factor rises — same damped-offset primitive the exterior tower scene uses. */
function ExplodingGroup({
  factorRef,
  direction,
  children,
}: {
  factorRef: RefObject<number>;
  direction: [number, number, number];
  children: React.ReactNode;
}) {
  const ref = useExplodeOffset(factorRef, direction);
  return <group ref={ref}>{children}</group>;
}

/** How far the perimeter/partition walls separate outward from the apartment's center at full explosion. */
const WALL_EXPLODE = 1.6;
/** Furniture only nudges out a little, revealing room layout without letting pieces overlap the receding walls. */
const FURNITURE_EXPLODE = 0.5;

function Furniture({
  position,
  size,
  color,
  roughness = 0.7,
  metalness = 0,
}: {
  position: [number, number, number];
  size: [number, number, number];
  color: string;
  roughness?: number;
  metalness?: number;
}) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={roughness} metalness={metalness} />
    </mesh>
  );
}

function RoomFloor({
  type,
  room,
  finish,
  selected,
  onClick,
}: {
  type: RoomType;
  room?: RoomView;
  finish: FinishSelection;
  selected: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const [cx, cz] = ROOM_CENTERS[type];
  const floorProps = FLOOR_MATERIAL_PROPS[finish.floorType];
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);
  return (
    <group>
      <mesh
        position={[cx, 0.01, cz]}
        onClick={onClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(e) => {
          e.stopPropagation();
          setHovered(false);
        }}
      >
        <boxGeometry args={[3.8, 0.02, 3.8]} />
        <meshStandardMaterial
          color={FLOOR_COLOR_HEX[finish.floorType]}
          emissive={selected ? SELECTED_TINT : hovered ? HOVER_TINT : "#000000"}
          emissiveIntensity={selected ? 0.5 : hovered ? 0.35 : 0}
          roughness={floorProps.roughness}
          metalness={floorProps.metalness}
        />
      </mesh>
      <Text position={[cx, 0.05, cz - 1.6]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.32} color="#334155" anchorX="center">
        {ROOM_LABELS[type]}
        {room ? ` (${room.overallProgressPct.toFixed(0)}%)` : ""}
      </Text>
    </group>
  );
}

function FurnitureForRoom({
  type,
  cabinetryColor,
  cabinetryProps,
}: {
  type: RoomType;
  cabinetryColor: string;
  cabinetryProps: { roughness: number; metalness: number };
}) {
  switch (type) {
    case "LIVING_ROOM":
      return (
        <>
          <Furniture position={[-2, 0.25, 3.2]} size={[2.2, 0.5, 0.8]} color="#64748b" />
          <Furniture position={[-2, 0.2, 2]} size={[0.8, 0.4, 0.5]} color="#c4a577" />
        </>
      );
    case "KITCHEN":
      return (
        <>
          <Furniture position={[2.8, 0.45, 3.3]} size={[1.6, 0.9, 0.6]} color={cabinetryColor} {...cabinetryProps} />
          <Furniture position={[1.3, 0.45, 3.3]} size={[0.6, 0.9, 0.6]} color="#52525b" roughness={0.3} />
        </>
      );
    case "BEDROOM":
      return (
        <>
          <Furniture position={[-2.3, 0.25, -2.8]} size={[1.8, 0.5, 2.2]} color="#94a3b8" />
          <Furniture position={[-3.5, 0.25, -1.8]} size={[0.5, 0.5, 0.5]} color={cabinetryColor} {...cabinetryProps} />
        </>
      );
    case "BATHROOM":
      return (
        <>
          <Furniture position={[2.8, 0.25, -3.3]} size={[1.4, 0.5, 0.8]} color="#f1f5f9" roughness={0.2} />
          <Furniture position={[1.3, 0.2, -3.3]} size={[0.4, 0.4, 0.5]} color="#f1f5f9" roughness={0.2} />
          <Furniture position={[1.3, 0.35, -1.3]} size={[0.8, 0.7, 0.4]} color={cabinetryColor} {...cabinetryProps} />
        </>
      );
  }
}

function InteriorContents({
  rooms,
  finish,
  selectedRoomId,
  showroom,
  lightingMood,
  explodeFactorRef,
  cinematicPlaying,
  onCinematicProgress,
  onCinematicFinished,
  onAnimationDone,
}: {
  rooms: RoomView[];
  finish: FinishSelection;
  selectedRoomId?: string;
  showroom?: boolean;
  lightingMood: LightingMood;
  explodeFactorRef: RefObject<number>;
  cinematicPlaying: boolean;
  onCinematicProgress: (t: number) => void;
  onCinematicFinished: () => void;
  onAnimationDone: () => void;
}) {
  const select = useTwinSelect();
  const roomsByType = new Map(rooms.map((r) => [r.type, r]));
  const wallColor = WALL_COLOR_HEX[finish.wallColor];
  const cabinetryColor = CABINETRY_COLOR_HEX[finish.cabinetryFinish];
  const wallProps = WALL_MATERIAL_PROPS[finish.wallColor];
  const cabinetryProps = CABINETRY_MATERIAL_PROPS[finish.cabinetryFinish];
  const rig = LIGHTING_RIGS[lightingMood];

  function stop(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
  }

  return (
    <>
      <CameraDollyIn onDone={onAnimationDone} />
      {cinematicPlaying && (
        <CinematicCameraRig waypoints={INTERIOR_PROMO_WAYPOINTS} duration={10} playing onProgress={onCinematicProgress} onFinished={onCinematicFinished} />
      )}
      <ambientLight intensity={rig.ambientIntensity} color={rig.ambientColor} />
      <directionalLight position={[6, 10, 4]} intensity={rig.sunIntensity} color={rig.sunColor} />
      <SceneEnvironment />
      {showroom && <InteriorPerson position={[-1.1, 0, 2.6]} />}

      {/* Perimeter walls — each recedes outward along its own facing direction when exploded */}
      <ExplodingGroup factorRef={explodeFactorRef} direction={[0, 0, -WALL_EXPLODE]}>
        <Wall position={[0, WALL_HEIGHT / 2, -4]} size={[8, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[0, 0, WALL_EXPLODE]}>
        <Wall position={[0, WALL_HEIGHT / 2, 4]} size={[8, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[-WALL_EXPLODE, 0, 0]}>
        <Wall position={[-4, WALL_HEIGHT / 2, 0]} size={[WALL_THICKNESS, WALL_HEIGHT, 8]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[WALL_EXPLODE, 0, 0]}>
        <Wall position={[4, WALL_HEIGHT / 2, 0]} size={[WALL_THICKNESS, WALL_HEIGHT, 8]} color={wallColor} {...wallProps} />
      </ExplodingGroup>

      {/* Internal partitions with a central hallway gap — same radial-outward treatment */}
      <ExplodingGroup factorRef={explodeFactorRef} direction={[0, 0, WALL_EXPLODE * 0.7]}>
        <Wall position={[0, WALL_HEIGHT / 2, 2.5]} size={[WALL_THICKNESS, WALL_HEIGHT, 3]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[0, 0, -WALL_EXPLODE * 0.7]}>
        <Wall position={[0, WALL_HEIGHT / 2, -2.5]} size={[WALL_THICKNESS, WALL_HEIGHT, 3]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[WALL_EXPLODE * 0.7, 0, 0]}>
        <Wall position={[2.5, WALL_HEIGHT / 2, 0]} size={[3, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} {...wallProps} />
      </ExplodingGroup>
      <ExplodingGroup factorRef={explodeFactorRef} direction={[-WALL_EXPLODE * 0.7, 0, 0]}>
        <Wall position={[-2.5, WALL_HEIGHT / 2, 0]} size={[3, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} {...wallProps} />
      </ExplodingGroup>

      {(Object.keys(ROOM_CENTERS) as RoomType[]).map((type) => {
        const [cx, cz] = ROOM_CENTERS[type];
        const len = Math.hypot(cx, cz) || 1;
        const furnitureDir: [number, number, number] = [(cx / len) * FURNITURE_EXPLODE, 0, (cz / len) * FURNITURE_EXPLODE];
        return (
          <group key={type}>
            <RoomFloor
              type={type}
              room={roomsByType.get(type)}
              finish={finish}
              selected={roomsByType.get(type)?.id === selectedRoomId}
              onClick={(e) => {
                stop(e);
                const room = roomsByType.get(type);
                if (room) select({ room: room.id });
              }}
            />
            <ExplodingGroup factorRef={explodeFactorRef} direction={furnitureDir}>
              <FurnitureForRoom type={type} cabinetryColor={cabinetryColor} cabinetryProps={cabinetryProps} />
            </ExplodingGroup>
          </group>
        );
      })}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[9, 9]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.9} />
      </mesh>
    </>
  );
}

/**
 * Interior promo path: (1) a wide aerial-ish establishing orbit over the whole unit,
 * (2) a dolly toward the living room/entrance, (3) a close orbit around the finished
 * kitchen showcasing the chosen finishes — the "cutaway showing personalized finishes"
 * shot the brief asks for, staying entirely within this unit's own canvas.
 */
const INTERIOR_PROMO_WAYPOINTS: CameraWaypoint[] = [
  { t: 0, position: [7, 8, 7], lookAt: [0, 0.4, 0] },
  { t: 0.2, position: [0.2, 9, 0.1], lookAt: [0, 0, 0] },
  { t: 0.4, position: [-6, 5.5, 7], lookAt: [0, 0.5, 0] },
  { t: 0.62, position: [-3.4, 2, 4.2], lookAt: [-2, 0.6, 2] },
  { t: 0.8, position: [3.6, 2.2, 4.6], lookAt: [2, 0.8, 3] },
  { t: 1, position: [1.6, 2.6, 1.2], lookAt: [2, 0.5, 3.2] },
];

export function UnitInteriorScene({
  rooms,
  finish,
  selectedRoomId,
  showroom,
  lightingMood,
  explodeFactorRef,
  cinematicPlaying,
  onCinematicProgress,
  onCinematicFinished,
  canvasRef,
}: {
  rooms: RoomView[];
  finish: FinishSelection;
  selectedRoomId?: string;
  showroom?: boolean;
  lightingMood: LightingMood;
  explodeFactorRef: RefObject<number>;
  cinematicPlaying: boolean;
  onCinematicProgress: (t: number) => void;
  onCinematicFinished: () => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const [controlsEnabled, setControlsEnabled] = useState(false);
  const orbitRef = useRef<OrbitControlsImpl | null>(null);
  const rig = LIGHTING_RIGS[lightingMood];

  function handleCinematicFinished() {
    // Same fix as the exterior scene: OrbitControls stays mounted through the flight (only
    // `enabled` toggles) so its internal target survives, then gets explicitly re-synced to
    // the rig's actual final aim point — otherwise the next orbit update snaps the camera
    // back toward the fixed free-roam target instead of where the cinematic shot ended.
    const lastLookAt = INTERIOR_PROMO_WAYPOINTS[INTERIOR_PROMO_WAYPOINTS.length - 1].lookAt;
    if (orbitRef.current) {
      orbitRef.current.target.set(...lastLookAt);
      orbitRef.current.update();
    }
    onCinematicFinished();
  }

  return (
    <Canvas
      ref={canvasRef}
      frameloop="always"
      camera={{ position: [15, 16, 15], fov: 45 }}
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
    >
      <color attach="background" args={[rig.background]} />
      <InteriorContents
        rooms={rooms}
        finish={finish}
        selectedRoomId={selectedRoomId}
        showroom={showroom}
        lightingMood={lightingMood}
        explodeFactorRef={explodeFactorRef}
        cinematicPlaying={cinematicPlaying}
        onCinematicProgress={onCinematicProgress}
        onCinematicFinished={handleCinematicFinished}
        onAnimationDone={() => setControlsEnabled(true)}
      />
      <ContactShadows position={[0, 0.001, 0]} opacity={0.3} scale={9} blur={1.6} far={2} />
      {/* Mounted once the dolly-in finishes, and kept mounted from then on (only `enabled`
          toggles) — never torn down around a cinematic flight, so its internal target state
          survives and doesn't need to be rediscovered from scratch every time. */}
      {controlsEnabled && (
        <OrbitControls ref={orbitRef} makeDefault enabled={!cinematicPlaying} minDistance={3} maxDistance={16} target={FREE_ORBIT_TARGET} maxPolarAngle={Math.PI / 2.1} />
      )}
    </Canvas>
  );
}
