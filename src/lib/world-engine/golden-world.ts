/**
 * The Golden World (mission section 22) — "AI World Campus," a small,
 * synthetic, deterministic world sized to be genuinely understandable at a
 * glance: a terrain, two buildings, a warehouse, two roads, a parking zone,
 * a sensor zone with one sensor, and one worker agent walking from parking
 * to Building A. This is the mission's own permanent test world (section
 * 22: "Este mundo será nuestra prueba permanente") — every entity here is
 * plain WorldEntity data, nothing construction/robot/naval-specific baked
 * into the engine to produce it.
 */
import type { WorldEntity, WorldState } from "./types";

export function buildGoldenWorldState(): WorldState {
  const entities: WorldEntity[] = [
    { id: "terrain", type: "terrain", name: "Terreno", position: { x: 0, y: -0.05, z: 0 }, dimensions: { width: 100, height: 0.1, depth: 100 }, properties: {}, relations: [], metadata: {} },
    {
      id: "building-a",
      type: "building",
      name: "Edificio A",
      position: { x: -20, y: 4, z: 10 },
      dimensions: { width: 12, height: 8, depth: 12 },
      properties: { capacity: 40, status: "active" },
      relations: [],
      metadata: {},
    },
    {
      id: "building-b",
      type: "building",
      name: "Edificio B",
      position: { x: 20, y: 4, z: 10 },
      dimensions: { width: 12, height: 8, depth: 12 },
      properties: { capacity: 25, status: "active" },
      relations: [],
      metadata: {},
    },
    {
      id: "warehouse",
      type: "building",
      name: "Almacén",
      position: { x: 0, y: 3, z: 32 },
      dimensions: { width: 20, height: 6, depth: 14 },
      properties: { capacity: 200, status: "active" },
      relations: [],
      metadata: {},
    },
    {
      id: "road-north",
      type: "road",
      name: "Camino Norte",
      position: { x: 0, y: 0, z: -22 },
      dimensions: { width: 70, height: 0.1, depth: 5 },
      properties: {},
      relations: [{ type: "connectedTo", targetId: "road-south" }],
      metadata: {},
    },
    {
      id: "road-south",
      type: "road",
      name: "Camino Sur",
      position: { x: 0, y: 0, z: 22 },
      dimensions: { width: 70, height: 0.1, depth: 5 },
      properties: {},
      relations: [{ type: "connectedTo", targetId: "road-north" }],
      metadata: {},
    },
    {
      id: "parking",
      type: "zone",
      name: "Estacionamiento",
      position: { x: -30, y: 0, z: -20 },
      dimensions: { width: 16, height: 0.1, depth: 16 },
      properties: {},
      relations: [],
      metadata: {},
    },
    {
      id: "sensor-zone",
      type: "zone",
      name: "Zona de Sensores",
      position: { x: 30, y: 0, z: -20 },
      dimensions: { width: 16, height: 0.1, depth: 16 },
      properties: {},
      relations: [{ type: "contains", targetId: "sensor-1" }],
      metadata: {},
    },
    {
      id: "sensor-1",
      type: "sensor",
      name: "Sensor 1",
      position: { x: 30, y: 2, z: -20 },
      properties: { sensorType: "motion_sensor", range: 18 },
      relations: [{ type: "locatedIn", targetId: "sensor-zone" }],
      metadata: {},
    },
    {
      id: "worker-1",
      type: "worker",
      name: "Trabajador 1",
      position: { x: -30, y: 0, z: -20 },
      properties: { speed: 2, state: "moving" },
      relations: [{ type: "locatedIn", targetId: "parking" }],
      metadata: { goal: { x: -20, z: 10 } }, // walks from Parking to Building A
    },
  ];

  return { entities };
}

export const GOLDEN_WORLD_NAME = "AI World Campus";
export const GOLDEN_WORLD_DOMAIN = "world";
