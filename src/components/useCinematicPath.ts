"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";

export interface CameraWaypoint {
  position: [number, number, number];
  lookAt: [number, number, number];
  /** Fraction of the total duration (0..1, ascending) at which this waypoint is reached. First entry must be 0, last must be 1. */
  t: number;
}

/** Smoothstep easing between waypoints, for an ease-in/ease-out feel on every leg of the path instead of constant-speed linear motion. */
function easeInOut(x: number): number {
  return x * x * (3 - 2 * x);
}

/**
 * Drives the camera through a scripted multi-shot path over `duration`
 * seconds while `playing` is true — the "cinematic orbit" behind the
 * promotional video exporter. Takes over the camera directly (bypassing
 * OrbitControls, which callers must unmount while playing so the two don't
 * fight over camera.position every frame).
 */
export function useCinematicPath({
  waypoints,
  duration,
  playing,
  onProgress,
  onFinished,
}: {
  waypoints: CameraWaypoint[];
  duration: number;
  playing: boolean;
  onProgress?: (t: number) => void;
  onFinished: () => void;
}) {
  const { camera } = useThree();
  const elapsed = useRef(0);
  const finished = useRef(false);
  const pos = useRef(new THREE.Vector3());
  const look = useRef(new THREE.Vector3());

  useFrame((_, delta) => {
    if (!playing) {
      elapsed.current = 0;
      finished.current = false;
      return;
    }
    if (finished.current) return;

    elapsed.current += delta;
    const t = Math.min(1, elapsed.current / duration);
    onProgress?.(t);

    let i = 0;
    while (i < waypoints.length - 2 && t > waypoints[i + 1].t) i++;
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const span = Math.max(1e-6, b.t - a.t);
    const localT = easeInOut(Math.min(1, Math.max(0, (t - a.t) / span)));

    pos.current.set(
      THREE.MathUtils.lerp(a.position[0], b.position[0], localT),
      THREE.MathUtils.lerp(a.position[1], b.position[1], localT),
      THREE.MathUtils.lerp(a.position[2], b.position[2], localT)
    );
    look.current.set(
      THREE.MathUtils.lerp(a.lookAt[0], b.lookAt[0], localT),
      THREE.MathUtils.lerp(a.lookAt[1], b.lookAt[1], localT),
      THREE.MathUtils.lerp(a.lookAt[2], b.lookAt[2], localT)
    );
    camera.position.copy(pos.current);
    camera.lookAt(look.current);

    if (t >= 1) {
      finished.current = true;
      onFinished();
    }
  });
}

/** JSX-friendly wrapper — mount inside <Canvas> alongside the scene it should fly through. */
export function CinematicCameraRig(props: Parameters<typeof useCinematicPath>[0]) {
  useCinematicPath(props);
  return null;
}
