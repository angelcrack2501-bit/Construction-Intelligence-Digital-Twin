"use client";

import { useRef, useState, type RefObject } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";

/**
 * Owns the exploded-view factor (0 = assembled, 1 = fully exploded) behind
 * the "Despiece de Estructura" slider.
 *
 * The factor lives in a ref (`factorRef`), not React state — every
 * exploding group reads it fresh every frame via useExplodeOffset below, so
 * changing it (by dragging the slider, or by the cinematic camera path
 * driving it automatically during a recording) never re-renders the 3D
 * tree. `factor`/`setFactor` are a thin state mirror kept only so the slider
 * UI itself can display and control the current value.
 */
export function useExplodedView(initial = 0) {
  const factorRef = useRef(initial);
  const [factor, setDisplay] = useState(initial);

  function setFactor(v: number) {
    factorRef.current = v;
    setDisplay(v);
  }

  return { factorRef, factor, setFactor };
}

/**
 * Smoothly damps a group's local position toward `direction * factorRef.current`
 * every frame via THREE.MathUtils.damp — the animation primitive behind every
 * exploded-view offset. `direction` is the fully-exploded (factor = 1) target
 * offset; consumers wrap the piece they want to separate (a floor, a row of
 * units, a run of MEP conduits) in `<group ref={useExplodeOffset(...)}>` and
 * leave their children's own coordinates untouched — this only adds a
 * translation on top, so it composes cleanly with the existing geometry.
 */
export function useExplodeOffset(factorRef: RefObject<number>, direction: [number, number, number], smoothing = 6) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const g = ref.current;
    if (!g) return;
    const f = factorRef.current;
    g.position.x = THREE.MathUtils.damp(g.position.x, direction[0] * f, smoothing, delta);
    g.position.y = THREE.MathUtils.damp(g.position.y, direction[1] * f, smoothing, delta);
    g.position.z = THREE.MathUtils.damp(g.position.z, direction[2] * f, smoothing, delta);
  });
  return ref;
}
