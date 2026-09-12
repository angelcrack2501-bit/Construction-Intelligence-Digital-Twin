"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { Instances, Instance } from "@react-three/drei";

/**
 * Deterministic small-int hash so "which units get a showroom figure" (or
 * which car gets which color) stays stable across re-renders instead of
 * re-randomizing every time the scene re-renders.
 */
export function stableHash(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return Math.abs(h);
}

const SKIN_COLOR = "#e0ac83";
const SHIRT_COLORS = ["#475569", "#1d4ed8", "#b45309", "#334155", "#0f766e"];

export interface ShowroomPerson {
  position: [number, number, number];
  /** World-unit height of the figure; exterior (tower-scale) and interior (room-scale) scenes use very different unit sizes. */
  scale: number;
  colorIdx: number;
}

/**
 * Low-poly human figures for scale/life in the commercial render — legs,
 * torso and head are each a single InstancedMesh draw call shared across
 * every figure, regardless of how many are placed.
 */
export function PeopleCluster({ people }: { people: ShowroomPerson[] }) {
  const legGeo = useMemo(() => new THREE.CylinderGeometry(0.09, 0.09, 0.42, 6), []);
  const torsoGeo = useMemo(() => new THREE.CapsuleGeometry(0.11, 0.24, 2, 6), []);
  const headGeo = useMemo(() => new THREE.SphereGeometry(0.075, 8, 8), []);
  const legMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#27272a", roughness: 0.85 }), []);
  const torsoMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.8 }), []);
  const headMat = useMemo(() => new THREE.MeshStandardMaterial({ color: SKIN_COLOR, roughness: 0.7 }), []);

  if (people.length === 0) return null;

  return (
    <>
      <Instances geometry={legGeo} material={legMat} limit={people.length}>
        {people.map((p, i) => (
          <Instance key={i} position={[p.position[0], p.position[1] + 0.21 * p.scale, p.position[2]]} scale={p.scale} />
        ))}
      </Instances>
      <Instances geometry={torsoGeo} material={torsoMat} limit={people.length}>
        {people.map((p, i) => (
          <Instance
            key={i}
            position={[p.position[0], p.position[1] + 0.54 * p.scale, p.position[2]]}
            scale={p.scale}
            color={SHIRT_COLORS[p.colorIdx % SHIRT_COLORS.length]}
          />
        ))}
      </Instances>
      <Instances geometry={headGeo} material={headMat} limit={people.length}>
        {people.map((p, i) => (
          <Instance key={i} position={[p.position[0], p.position[1] + 0.78 * p.scale, p.position[2]]} scale={p.scale} />
        ))}
      </Instances>
    </>
  );
}

/** Trunk + foliage, each one InstancedMesh draw call for every tree on the site. */
export function TreeCluster({ positions }: { positions: [number, number, number][] }) {
  const trunkGeo = useMemo(() => new THREE.CylinderGeometry(0.045, 0.06, 0.5, 6), []);
  const foliageGeo = useMemo(() => new THREE.ConeGeometry(0.32, 0.7, 7), []);
  const trunkMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6b4423", roughness: 0.9 }), []);
  const foliageMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3f7d3a", roughness: 0.85 }), []);

  if (positions.length === 0) return null;

  return (
    <>
      <Instances geometry={trunkGeo} material={trunkMat} limit={positions.length}>
        {positions.map((p, i) => (
          <Instance key={i} position={[p[0], p[1] + 0.25, p[2]]} />
        ))}
      </Instances>
      <Instances geometry={foliageGeo} material={foliageMat} limit={positions.length}>
        {positions.map((p, i) => {
          const jitter = 1 + (stableHash(`tree${i}`) % 20) / 100;
          return <Instance key={i} position={[p[0], p[1] + 0.68, p[2]]} scale={[jitter, jitter, jitter]} />;
        })}
      </Instances>
    </>
  );
}

export interface ShowroomCar {
  position: [number, number, number];
  rotationY: number;
  color: string;
}

const WHEEL_OFFSETS: [number, number][] = [
  [0.18, 0.12],
  [0.18, -0.12],
  [-0.18, 0.12],
  [-0.18, -0.12],
];

/** Simple low-poly car (body + cabin + 4 wheels), each part instanced once across every car. */
export function CarCluster({ cars }: { cars: ShowroomCar[] }) {
  const bodyGeo = useMemo(() => new THREE.BoxGeometry(0.55, 0.16, 0.28), []);
  const cabinGeo = useMemo(() => new THREE.BoxGeometry(0.32, 0.13, 0.24), []);
  const wheelGeo = useMemo(() => new THREE.CylinderGeometry(0.07, 0.07, 0.06, 10), []);
  const bodyMat = useMemo(() => new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3 }), []);
  const cabinMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#cbd5e1", roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.7 }),
    []
  );
  const wheelMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#18181b", roughness: 0.9 }), []);

  if (cars.length === 0) return null;

  return (
    <>
      <Instances geometry={bodyGeo} material={bodyMat} limit={cars.length}>
        {cars.map((c, i) => (
          <Instance key={i} position={[c.position[0], c.position[1] + 0.11, c.position[2]]} rotation={[0, c.rotationY, 0]} color={c.color} />
        ))}
      </Instances>
      <Instances geometry={cabinGeo} material={cabinMat} limit={cars.length}>
        {cars.map((c, i) => (
          <Instance key={i} position={[c.position[0], c.position[1] + 0.24, c.position[2]]} rotation={[0, c.rotationY, 0]} />
        ))}
      </Instances>
      <Instances geometry={wheelGeo} material={wheelMat} limit={cars.length * 4}>
        {cars.flatMap((c, i) => {
          const cos = Math.cos(c.rotationY);
          const sin = Math.sin(c.rotationY);
          return WHEEL_OFFSETS.map(([ox, oz], wi) => {
            const wx = c.position[0] + ox * cos - oz * sin;
            const wz = c.position[2] + ox * sin + oz * cos;
            return <Instance key={`${i}-${wi}`} position={[wx, c.position[1] + 0.07, wz]} rotation={[Math.PI / 2, 0, c.rotationY]} />;
          });
        })}
      </Instances>
    </>
  );
}

/** A bench + lamppost pair, instanced across every placement — dresses the entry walkways. */
export function StreetFurnitureCluster({ positions }: { positions: [number, number, number][] }) {
  const benchGeo = useMemo(() => new THREE.BoxGeometry(0.5, 0.05, 0.18), []);
  const poleGeo = useMemo(() => new THREE.CylinderGeometry(0.02, 0.02, 0.55, 6), []);
  const lampGeo = useMemo(() => new THREE.SphereGeometry(0.05, 8, 8), []);
  const woodMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#8b5e34", roughness: 0.8 }), []);
  const poleMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3f3f46", roughness: 0.6, metalness: 0.4 }), []);
  const lampMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#fef3c7", emissive: "#fde68a", emissiveIntensity: 0.6, roughness: 0.4 }),
    []
  );

  if (positions.length === 0) return null;

  return (
    <>
      <Instances geometry={benchGeo} material={woodMat} limit={positions.length}>
        {positions.map((p, i) => (
          <Instance key={i} position={[p[0] - 0.4, p[1] + 0.1, p[2]]} />
        ))}
      </Instances>
      <Instances geometry={poleGeo} material={poleMat} limit={positions.length}>
        {positions.map((p, i) => (
          <Instance key={i} position={[p[0] + 0.4, p[1] + 0.28, p[2]]} />
        ))}
      </Instances>
      <Instances geometry={lampGeo} material={lampMat} limit={positions.length}>
        {positions.map((p, i) => (
          <Instance key={i} position={[p[0] + 0.4, p[1] + 0.56, p[2]]} />
        ))}
      </Instances>
    </>
  );
}

/** A single, larger-scale figure for the unit-interior dollhouse view — only one is ever needed there, so a plain mesh group (not instanced) is simplest. */
export function InteriorPerson({ position }: { position: [number, number, number] }) {
  return (
    <group position={position} scale={1.25}>
      <mesh position={[0, 0.21, 0]}>
        <cylinderGeometry args={[0.09, 0.09, 0.42, 8]} />
        <meshStandardMaterial color="#27272a" roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.54, 0]}>
        <capsuleGeometry args={[0.11, 0.24, 4, 8]} />
        <meshStandardMaterial color="#1d4ed8" roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.78, 0]}>
        <sphereGeometry args={[0.075, 12, 12]} />
        <meshStandardMaterial color={SKIN_COLOR} roughness={0.7} />
      </mesh>
    </group>
  );
}
