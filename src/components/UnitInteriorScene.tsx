"use client";

import { useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls, OrthographicCamera, PerspectiveCamera, ContactShadows } from "@react-three/drei";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { FinishSelection } from "@/lib/twin/finish-selection";
import type { RoomView, RoomType } from "@/lib/twin/rooms";
import { useTwinSelect } from "./use-twin-select";
import { InteriorPerson } from "./ShowroomDressing";
import { CinematicCameraRig, type CameraWaypoint } from "./useCinematicPath";
import { SceneEnvironment } from "./SceneEnvironment";
import { ApartmentModel } from "./ApartmentModel";
import { LIGHTING_RIGS, type LightingMood, type TypologyId } from "./scene-presets";

/** Stable array reference (module scope) for OrbitControls' free-roam target — same fix as the exterior scene's INITIAL_CAMERA_POSITION: a fresh array literal every render can make drei re-apply the prop unnecessarily. */
const FREE_ORBIT_TARGET: [number, number, number] = [0, 0.5, 0];
/** "Modo Plano" — camara ortografica mirando derecho hacia abajo (blueprint), en el
 * mismo eje Y-up que exporta Blender. Posicion alta en Y, sin tilt. */
const PLANO_CAMERA_POSITION: [number, number, number] = [0, 14, 0.001];
const PLANO_ZOOM = 42;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/** The "smooth zoom" the brief asks for: dollies the camera in from a wide establishing shot to the resting close-up over ~0.7s, then hands off to OrbitControls. */
function CameraDollyIn({ onDone }: { onDone: () => void }) {
  const { camera } = useThree();
  const start = useRef(new THREE.Vector3(13, 12, 13));
  // Resting angle: x === z gives an exact 45° azimuth around the target, and the
  // raised y produces the elevated "Dollhouse" look-down — a perspective-camera
  // substitute for a literal orthographic swap (kept consistent with the exterior
  // scene's OrthographicCamera decision: swapping cameras here would break this
  // lerp-based dolly-in and the cinematic flight, which only animate a perspective camera).
  // End distance/height tuned for the real Blender apartment's proportions (a wide,
  // deliberately low "media altura" dollhouse cutaway — not the old 2.4m-tall procedural room).
  const end = useRef(new THREE.Vector3(6, 6, 6));
  const t = useRef(0);
  const finished = useRef(false);
  useFrame((_, delta) => {
    if (finished.current) return;
    t.current = Math.min(1, t.current + delta / 0.7);
    camera.position.lerpVectors(start.current, end.current, easeOutCubic(t.current));
    camera.lookAt(0, 0.4, 0);
    if (t.current >= 1) {
      finished.current = true;
      onDone();
    }
  });
  return null;
}

function InteriorContents({
  finish,
  typology,
  rooms,
  selectedRoomId,
  showroom,
  lightingMood,
  explodeFactorRef,
  cinematicPlaying,
  onCinematicProgress,
  onCinematicFinished,
  onAnimationDone,
  modoPlano,
}: {
  finish: FinishSelection;
  typology: TypologyId;
  rooms: RoomView[];
  selectedRoomId?: string;
  showroom?: boolean;
  lightingMood: LightingMood;
  explodeFactorRef: RefObject<number>;
  cinematicPlaying: boolean;
  onCinematicProgress: (t: number) => void;
  onCinematicFinished: () => void;
  onAnimationDone: () => void;
  modoPlano: boolean;
}) {
  const rig = LIGHTING_RIGS[lightingMood];
  const select = useTwinSelect();

  /** Resolves a clicked object's roomHint (a RoomType) to this unit's actual Room row and pushes it as the real URL selection — same mechanism the old procedural RoomFloor used. */
  function handleSelectRoom(roomType: RoomType) {
    const room = rooms.find((r) => r.type === roomType);
    if (room) select({ room: room.id });
  }

  return (
    <>
      {/* Modo Plano usa una camara ortografica fija (ver UnitInteriorScene) en vez
          del dolly-in perspectivo - no tiene sentido animar un acercamiento hacia
          un plano arquitectonico, se muestra completo de una. */}
      {!modoPlano && <CameraDollyIn onDone={onAnimationDone} />}
      {cinematicPlaying && (
        <CinematicCameraRig waypoints={INTERIOR_PROMO_WAYPOINTS} duration={10} playing onProgress={onCinematicProgress} onFinished={onCinematicFinished} />
      )}
      <ambientLight intensity={rig.ambientIntensity} color={rig.ambientColor} />
      <directionalLight
        position={[6, 10, 4]}
        intensity={rig.sunIntensity}
        color={rig.sunColor}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-6}
        shadow-camera-right={6}
        shadow-camera-top={6}
        shadow-camera-bottom={-6}
        shadow-camera-near={0.5}
        shadow-camera-far={20}
      />
      <SceneEnvironment />
      {showroom && <InteriorPerson position={[-1.1, 0, 2.6]} />}

      {/* The real Blender-built apartment (see ApartmentModel.tsx) is now the ONLY
          geometry drawn here — no procedural walls/partitions/room-floors/furniture
          fallback. Per-room/per-object click selection is restored via the stable
          identity layer in src/lib/twin/scene-object.ts (see that file's header and
          ApartmentModel.tsx for how a clicked mesh resolves back to a real Prisma
          Room), rather than via one floor mesh per room like the old procedural
          scene — this model has a single floor mesh for the whole unit. */}
      <ApartmentModel
        typology={typology}
        finish={finish}
        explodeFactorRef={explodeFactorRef}
        rooms={rooms}
        selectedRoomId={selectedRoomId}
        onSelectRoom={handleSelectRoom}
      />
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
  finish,
  typology,
  rooms,
  selectedRoomId,
  showroom,
  lightingMood,
  explodeFactorRef,
  cinematicPlaying,
  onCinematicProgress,
  onCinematicFinished,
  canvasRef,
  modoPlano = false,
}: {
  finish: FinishSelection;
  typology: TypologyId;
  rooms: RoomView[];
  selectedRoomId?: string;
  showroom?: boolean;
  lightingMood: LightingMood;
  explodeFactorRef: RefObject<number>;
  cinematicPlaying: boolean;
  onCinematicProgress: (t: number) => void;
  onCinematicFinished: () => void;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  /** "Modo Plano" — vista de planta arquitectonica: camara ortografica cenital
   * fija, sin rotacion (solo pan/zoom), sobre el mismo modelo real. */
  modoPlano?: boolean;
}) {
  // Tracks only whether the perspective dolly-in has finished — the ONE thing
  // that legitimately needs its own state (it's an animation completion event,
  // not a value derivable from existing props). Whether OrbitControls should be
  // enabled is then a plain derived expression below, not a second piece of
  // state kept in sync via an effect: Modo Plano has no dolly-in to wait for
  // (its orthographic top-down camera is shown fully formed immediately), so
  // controls are enabled whenever EITHER condition holds.
  const [dollyDone, setDollyDone] = useState(false);
  const controlsEnabled = modoPlano || dollyDone;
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
      shadows="soft"
      gl={{ toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.1 }}
    >
      <color attach="background" args={[rig.background]} />
      {/* Modo Plano reemplaza la perspectiva por una ortografica cenital fija -
          igual truco que la vista Isometrica/Dollhouse de la escena exterior. */}
      {modoPlano ? (
        <OrthographicCamera makeDefault position={PLANO_CAMERA_POSITION} zoom={PLANO_ZOOM} near={0.1} far={50} />
      ) : (
        <PerspectiveCamera makeDefault position={[13, 12, 13]} fov={45} />
      )}
      <InteriorContents
        finish={finish}
        typology={typology}
        rooms={rooms}
        selectedRoomId={selectedRoomId}
        showroom={showroom}
        lightingMood={lightingMood}
        explodeFactorRef={explodeFactorRef}
        cinematicPlaying={cinematicPlaying}
        onCinematicProgress={onCinematicProgress}
        onCinematicFinished={handleCinematicFinished}
        onAnimationDone={() => setDollyDone(true)}
        modoPlano={modoPlano}
      />
      <ContactShadows position={[0, 0.001, 0]} opacity={0.3} scale={9} blur={1.6} far={2} />
      {/* Mounted once the dolly-in finishes, and kept mounted from then on (only `enabled`
          toggles) — never torn down around a cinematic flight, so its internal target state
          survives and doesn't need to be rediscovered from scratch every time. En Modo Plano
          se bloquea la rotacion (enableRotate=false) - solo pan/zoom, como un plano real. */}
      {controlsEnabled && (
        <OrbitControls
          ref={orbitRef}
          makeDefault
          enabled={!cinematicPlaying}
          enableRotate={!modoPlano}
          minDistance={3}
          maxDistance={16}
          target={FREE_ORBIT_TARGET}
          maxPolarAngle={Math.PI / 2.1}
        />
      )}
    </Canvas>
  );
}
