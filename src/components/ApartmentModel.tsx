"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useCursor, useGLTF } from "@react-three/drei";
import type { FinishSelection } from "@/lib/twin/finish-selection";
import { WALL_COLOR_HEX, FLOOR_COLOR_HEX, CABINETRY_COLOR_HEX } from "@/lib/twin/finish-colors";
import type { RoomView, RoomType } from "@/lib/twin/rooms";
import { classifyApartmentNode, RESOLVABLE_ROOM_HINTS, type SceneObjectDescriptor } from "@/lib/twin/scene-object";
import type { TypologyId } from "./scene-presets";

/**
 * Real apartment model built in Blender (bpy) — see
 * Proyecto_3D_Engine/scripts/escena_apto_comercial.py in the sibling 3D-engine
 * project. Bundles all three typologies as one GLB (no collection/group nodes
 * survived the glTF export — Blender flattened everything to siblings under
 * the scene root), each object prefixed by typology letter (e.g. "B_Piso",
 * "B_Sofa_Base"). This component filters by that prefix client-side instead
 * of loading three separate files.
 *
 * STABLE IDENTITY: every kept mesh is classified by
 * `src/lib/twin/scene-object.ts` into a `SceneObjectDescriptor` — a stable
 * `objectId` plus which Prisma RoomType it belongs to, if any. The shipped
 * .glb has already been run through `scripts/annotate-apartment-glb.ts`,
 * which bakes that same classification into each node's glTF `extras`;
 * three.js's GLTFLoader copies `extras` into `Object3D.userData`
 * automatically, so `child.userData.objectId` is present with zero
 * client-side re-classification. The live re-classify-by-name call below is
 * only a fallback for an un-annotated re-export (e.g. a fresh Blender export
 * that hasn't been through the annotation script yet) — see that file's
 * header comment for the full identity contract.
 *
 * Each object is rendered as its own `<primitive>` (not buried inside one
 * opaque group) specifically so R3F's event system can raycast and select
 * individual objects — this is what restores per-room/per-object click
 * selection that the original procedural scene had and a naive whole-model
 * swap would otherwise silently drop.
 *
 * The model's own baked-in lights (names starting with Sol_, Relleno_ or
 * Lampara_Interior_ — one set per Blender lighting preset) are intentionally
 * NOT rendered here: this app already has its own live lighting-mood system
 * (LIGHTING_RIGS) driving real Canvas lights, and mixing both would
 * double-light the scene. They aren't THREE.Mesh instances anyway (glTF
 * KHR_lights_punctual nodes), so the mesh-only traversal below already skips
 * them without special-casing.
 */
const MODEL_URL = "/models/gemelo_digital_demo.glb";
useGLTF.preload(MODEL_URL);

const TYPOLOGY_PREFIX: Record<TypologyId, string> = { A: "A_", B: "B_", C: "C_" };

/** Target footprint width (meters) every typology gets normalized to, so switching
 * typology never changes the apparent scale — same normalize-at-runtime approach
 * SofaModel (in UnitInteriorScene.tsx) uses for the one other real GLB in this app. */
const TARGET_WIDTH = 7.5;

/** How far walls/railings lift straight up at full "explode" — a dollhouse-style
 * roof-off reveal, standing in for the procedural scene's per-wall outward
 * explode (this model has no single outward normal per wall to generalize that to). */
const WALL_LIFT = 2.2;

const HOVER_TINT = "#7dd3fc";
const SELECTED_TINT = "#f59e0b";

interface PreparedObject {
  mesh: THREE.Mesh;
  descriptor: SceneObjectDescriptor;
}

function descriptorFromUserData(userData: Record<string, unknown>): SceneObjectDescriptor | null {
  if (typeof userData.objectId !== "string") return null;
  return {
    objectId: userData.objectId,
    sourceName: typeof userData.sourceName === "string" ? userData.sourceName : userData.objectId,
    typology: userData.typology as TypologyId,
    category: userData.category as SceneObjectDescriptor["category"],
    roomHint: (userData.roomHint as RoomType | null) ?? null,
    materialSlot: (userData.materialSlot as SceneObjectDescriptor["materialSlot"]) ?? null,
    selectable: userData.selectable !== false,
    label: typeof userData.label === "string" ? userData.label : userData.objectId,
  };
}

export function ApartmentModel({
  typology,
  finish,
  explodeFactorRef,
  rooms,
  selectedRoomId,
  onSelectRoom,
}: {
  typology: TypologyId;
  finish: FinishSelection;
  explodeFactorRef: RefObject<number>;
  /** Real per-unit rooms from Prisma — resolves a clicked object's `roomHint` to an actual Room row. */
  rooms: RoomView[];
  selectedRoomId?: string;
  onSelectRoom: (roomType: RoomType) => void;
}) {
  const { scene } = useGLTF(MODEL_URL);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  useCursor(hoveredId !== null);

  const { objects, transform } = useMemo(() => {
    const prefix = TYPOLOGY_PREFIX[typology];
    const objects: PreparedObject[] = [];

    scene.traverse((child) => {
      if (!(child instanceof THREE.Mesh) || !child.name.startsWith(prefix)) return;
      const clone = child.clone();
      clone.material = (child.material as THREE.Material).clone();
      clone.castShadow = true;
      clone.receiveShadow = true;
      const descriptor = descriptorFromUserData(child.userData) ?? classifyApartmentNode(child.name);
      objects.push({ mesh: clone, descriptor });
    });

    // Normalize scale/position the same way SofaModel does: measure the real
    // bounding box across every kept object, scale to a consistent target
    // width, then sit it on y=0 centered on X/Z — independent of whatever
    // world offset each typology had in the Blender scene (A/B/C were laid
    // out side by side there). Done via a throwaway probe group so the math
    // matches exactly, but each mesh is detached again afterward and stays
    // an individually addressable object (see render below), not a child of
    // one opaque group.
    const probe = new THREE.Group();
    for (const o of objects) probe.add(o.mesh);
    probe.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(probe);
    const rawSize = new THREE.Vector3();
    rawBox.getSize(rawSize);
    const scale = rawSize.x > 0.001 ? TARGET_WIDTH / rawSize.x : 1;
    probe.scale.setScalar(scale);
    probe.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(probe);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);
    for (const o of objects) probe.remove(o.mesh);

    return {
      objects,
      transform: { scale, offset: [-center.x, -scaledBox.min.y, -center.z] as [number, number, number] },
    };
  }, [scene, typology]);

  // Approximate per-room hit-volumes (in the same pre-normalization local
  // space as the meshes) so clicking bare floor between furniture still
  // selects that room, matching the old procedural RoomFloor's whole-slab
  // click target. Best-effort footprint from the union of that room's own
  // objects' bounding boxes — it can overlap slightly with an adjacent
  // room's volume at a shared wall, which is an acceptable approximation
  // for a PoC, not a claim of exact architectural boundaries.
  const roomVolumes = useMemo(() => {
    const result: { type: RoomType; center: [number, number, number]; size: [number, number, number] }[] = [];
    for (const roomType of RESOLVABLE_ROOM_HINTS) {
      const matching = objects.filter((o) => o.descriptor.roomHint === roomType);
      if (matching.length === 0) continue;
      const box = new THREE.Box3();
      for (const { mesh } of matching) box.expandByObject(mesh.clone());
      if (!isFinite(box.min.x)) continue;
      result.push({
        type: roomType,
        center: [(box.min.x + box.max.x) / 2, 0.03, (box.min.z + box.max.z) / 2],
        size: [Math.max(box.max.x - box.min.x, 0.1), 0.06, Math.max(box.max.z - box.min.z, 0.1)],
      });
    }
    return result;
  }, [objects]);

  // react-hooks/immutability (part of eslint-config-next's React Compiler
  // ruleset) forbids mutating a value that traces back to a hook's return —
  // which is exactly what real-time 3D needs to do every frame (tint a
  // material, lift a wall). The mesh instances built inside the `objects`
  // useMemo above carry that taint by construction, so the fix isn't a ref
  // that merely COPIES the array (the compiler's static analysis still
  // follows that chain) — it's the same pattern useExplodeOffset (above,
  // useExplodedView.ts) already uses for this exact class of problem: a
  // plain `useRef` container populated ONLY through each object's own
  // React-managed `ref` callback on its JSX element. That's a genuinely
  // different, un-tainted path from the hook's perspective, and it's also
  // just correct: it's the live, currently-mounted instance, not a snapshot.
  const meshRegistryRef = useRef(new Map<string, THREE.Mesh>());
  function registerMesh(objectId: string) {
    return (el: THREE.Object3D | null) => {
      if (el) meshRegistryRef.current.set(objectId, el as THREE.Mesh);
      else meshRegistryRef.current.delete(objectId);
    };
  }

  // Live Material Switcher: recolor the specific objects that represent
  // floor/walls/cabinetry, mirroring what the procedural scene did with
  // WALL_COLOR_HEX/FLOOR_COLOR_HEX/CABINETRY_COLOR_HEX — so the sidebar's
  // finish swatches keep working on the real model instead of silently doing
  // nothing once it replaces the procedural boxes.
  useEffect(() => {
    for (const { descriptor } of objects) {
      const mesh = meshRegistryRef.current.get(descriptor.objectId);
      const mat = mesh?.material as THREE.MeshStandardMaterial | undefined;
      if (!mat?.color) continue;
      if (descriptor.materialSlot === "floor") mat.color.set(FLOOR_COLOR_HEX[finish.floorType]);
      else if (descriptor.materialSlot === "wall") mat.color.set(WALL_COLOR_HEX[finish.wallColor]);
      else if (descriptor.materialSlot === "cabinetry") mat.color.set(CABINETRY_COLOR_HEX[finish.cabinetryFinish]);
    }
  }, [objects, meshRegistryRef, finish]);

  // Hover/selection feedback. Hover tints just the hovered object (finer
  // grained than the old procedural scene, which could only highlight a
  // whole room at once). Selection tints every object belonging to the
  // currently-selected Room, so the whole room reads as "selected" — the
  // same whole-room feedback the procedural RoomFloor gave, now derived from
  // the real per-object room binding instead of one big floor mesh.
  useEffect(() => {
    const selectedRoomType = rooms.find((r) => r.id === selectedRoomId)?.type ?? null;
    for (const { descriptor } of objects) {
      const mesh = meshRegistryRef.current.get(descriptor.objectId);
      const mat = mesh?.material as THREE.MeshStandardMaterial | undefined;
      if (!mat?.emissive) continue;
      const isSelected = descriptor.roomHint !== null && descriptor.roomHint === selectedRoomType;
      const isHovered = descriptor.objectId === hoveredId;
      mat.emissive.set(isSelected ? SELECTED_TINT : isHovered ? HOVER_TINT : "#000000");
      mat.emissiveIntensity = isSelected ? 0.45 : isHovered ? 0.3 : 0;
    }
  }, [objects, meshRegistryRef, rooms, selectedRoomId, hoveredId]);

  // "Despiece de Estructura" for the real model: walls/railings lift
  // straight up to reveal the layout, instead of the procedural scene's
  // per-wall outward slide (this geometry has no generic per-wall outward
  // normal to reuse that trick with).
  useFrame(() => {
    const factor = explodeFactorRef.current ?? 0;
    for (const { descriptor } of objects) {
      if (descriptor.category !== "wall") continue;
      meshRegistryRef.current.get(descriptor.objectId)?.position.setY(factor * WALL_LIFT);
    }
  });

  function handleObjectClick(descriptor: SceneObjectDescriptor) {
    return (e: ThreeEvent<MouseEvent>) => {
      e.stopPropagation();
      if (descriptor.roomHint) onSelectRoom(descriptor.roomHint);
    };
  }

  function handlePointerOver(id: string) {
    return (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setHoveredId(id);
    };
  }

  function handlePointerOut(id: string) {
    return (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      setHoveredId((current) => (current === id ? null : current));
    };
  }

  return (
    <group scale={transform.scale} position={transform.offset}>
      {objects.map(({ mesh, descriptor }) => (
        <primitive
          key={descriptor.objectId}
          object={mesh}
          ref={registerMesh(descriptor.objectId)}
          onClick={descriptor.selectable ? handleObjectClick(descriptor) : undefined}
          onPointerOver={descriptor.selectable ? handlePointerOver(descriptor.objectId) : undefined}
          onPointerOut={descriptor.selectable ? handlePointerOut(descriptor.objectId) : undefined}
        />
      ))}
      {roomVolumes.map(({ type, center, size }) => (
        <mesh
          key={`room-hitvolume-${type}`}
          position={center}
          onClick={(e) => {
            e.stopPropagation();
            onSelectRoom(type);
          }}
          onPointerOver={handlePointerOver(`room-${type}`)}
          onPointerOut={handlePointerOut(`room-${type}`)}
        >
          <boxGeometry args={size} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
