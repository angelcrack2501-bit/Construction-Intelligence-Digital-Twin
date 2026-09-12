"use client";

import { useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, Text } from "@react-three/drei";
import { useTwinSelect } from "./use-twin-select";
import type { RoomView, RoomType } from "@/lib/twin/rooms";
import type { FinishSelection } from "@/lib/twin/finish-selection";
import { WALL_COLOR_HEX, FLOOR_COLOR_HEX, CABINETRY_COLOR_HEX } from "@/lib/twin/finish-colors";

const SELECTED_TINT = "#f59e0b";
const WALL_HEIGHT = 2.4;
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

function Wall({ position, size, color }: { position: [number, number, number]; size: [number, number, number]; color: string }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={0.9} />
    </mesh>
  );
}

function Furniture({ position, size, color, roughness = 0.7 }: { position: [number, number, number]; size: [number, number, number]; color: string; roughness?: number }) {
  return (
    <mesh position={position}>
      <boxGeometry args={size} />
      <meshStandardMaterial color={color} roughness={roughness} />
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
  return (
    <group>
      <mesh position={[cx, 0.01, cz]} onClick={onClick}>
        <boxGeometry args={[3.8, 0.02, 3.8]} />
        <meshStandardMaterial
          color={FLOOR_COLOR_HEX[finish.floorType]}
          emissive={selected ? SELECTED_TINT : "#000000"}
          emissiveIntensity={selected ? 0.5 : 0}
          roughness={0.6}
        />
      </mesh>
      <Text position={[cx, 0.05, cz - 1.6]} rotation={[-Math.PI / 2, 0, 0]} fontSize={0.32} color="#334155" anchorX="center">
        {ROOM_LABELS[type]}
        {room ? ` (${room.overallProgressPct.toFixed(0)}%)` : ""}
      </Text>
    </group>
  );
}

function FurnitureForRoom({ type, cabinetryColor }: { type: RoomType; cabinetryColor: string }) {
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
          <Furniture position={[2.8, 0.45, 3.3]} size={[1.6, 0.9, 0.6]} color={cabinetryColor} />
          <Furniture position={[1.3, 0.45, 3.3]} size={[0.6, 0.9, 0.6]} color="#52525b" roughness={0.3} />
        </>
      );
    case "BEDROOM":
      return (
        <>
          <Furniture position={[-2.3, 0.25, -2.8]} size={[1.8, 0.5, 2.2]} color="#94a3b8" />
          <Furniture position={[-3.5, 0.25, -1.8]} size={[0.5, 0.5, 0.5]} color={cabinetryColor} />
        </>
      );
    case "BATHROOM":
      return (
        <>
          <Furniture position={[2.8, 0.25, -3.3]} size={[1.4, 0.5, 0.8]} color="#f1f5f9" roughness={0.2} />
          <Furniture position={[1.3, 0.2, -3.3]} size={[0.4, 0.4, 0.5]} color="#f1f5f9" roughness={0.2} />
          <Furniture position={[1.3, 0.35, -1.3]} size={[0.8, 0.7, 0.4]} color={cabinetryColor} />
        </>
      );
  }
}

function InteriorContents({
  rooms,
  finish,
  selectedRoomId,
  onAnimationDone,
}: {
  rooms: RoomView[];
  finish: FinishSelection;
  selectedRoomId?: string;
  onAnimationDone: () => void;
}) {
  const select = useTwinSelect();
  const roomsByType = new Map(rooms.map((r) => [r.type, r]));
  const wallColor = WALL_COLOR_HEX[finish.wallColor];
  const cabinetryColor = CABINETRY_COLOR_HEX[finish.cabinetryFinish];

  function stop(e: ThreeEvent<MouseEvent>) {
    e.stopPropagation();
  }

  return (
    <>
      <CameraDollyIn onDone={onAnimationDone} />
      <ambientLight intensity={0.85} />
      <directionalLight position={[6, 10, 4]} intensity={0.7} />

      {/* Perimeter walls */}
      <Wall position={[0, WALL_HEIGHT / 2, -4]} size={[8, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} />
      <Wall position={[0, WALL_HEIGHT / 2, 4]} size={[8, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} />
      <Wall position={[-4, WALL_HEIGHT / 2, 0]} size={[WALL_THICKNESS, WALL_HEIGHT, 8]} color={wallColor} />
      <Wall position={[4, WALL_HEIGHT / 2, 0]} size={[WALL_THICKNESS, WALL_HEIGHT, 8]} color={wallColor} />

      {/* Internal partitions with a central hallway gap */}
      <Wall position={[0, WALL_HEIGHT / 2, 2.5]} size={[WALL_THICKNESS, WALL_HEIGHT, 3]} color={wallColor} />
      <Wall position={[0, WALL_HEIGHT / 2, -2.5]} size={[WALL_THICKNESS, WALL_HEIGHT, 3]} color={wallColor} />
      <Wall position={[2.5, WALL_HEIGHT / 2, 0]} size={[3, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} />
      <Wall position={[-2.5, WALL_HEIGHT / 2, 0]} size={[3, WALL_HEIGHT, WALL_THICKNESS]} color={wallColor} />

      {(Object.keys(ROOM_CENTERS) as RoomType[]).map((type) => (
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
          <FurnitureForRoom type={type} cabinetryColor={cabinetryColor} />
        </group>
      ))}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[9, 9]} />
        <meshStandardMaterial color="#d4d4d8" roughness={0.9} />
      </mesh>
    </>
  );
}

export function UnitInteriorScene({
  rooms,
  finish,
  selectedRoomId,
}: {
  rooms: RoomView[];
  finish: FinishSelection;
  selectedRoomId?: string;
}) {
  const [controlsEnabled, setControlsEnabled] = useState(false);

  return (
    <Canvas frameloop="always" camera={{ position: [15, 16, 15], fov: 45 }}>
      <color attach="background" args={["#eef1f5"]} />
      <InteriorContents rooms={rooms} finish={finish} selectedRoomId={selectedRoomId} onAnimationDone={() => setControlsEnabled(true)} />
      {controlsEnabled && <OrbitControls makeDefault minDistance={3} maxDistance={16} target={[0, 0.8, 0]} maxPolarAngle={Math.PI / 2.1} />}
    </Canvas>
  );
}
