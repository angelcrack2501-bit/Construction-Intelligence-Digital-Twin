/**
 * Room-level ("dollhouse" interior) data. Rooms carry no snapshot of their
 * own — each room's per-task progress (hydraulic/electrical, tiling or
 * flooring, painting) is computed on read by slicing the tower's real
 * Interior Finishes activity: first by floor (same floorSlice formula used
 * for units and MEP conduit), then by task order within that floor's slice.
 * This is the same "derive from the real schedule, never invent a second
 * number" rule used everywhere else in the twin.
 */
import { prisma } from "../prisma";
import { floorSlice, progressAtDay, scheduleSlipDays, deriveStatus } from "./schedule";
import { buildTowerScheduleMap } from "./mep";

export type RoomType = "LIVING_ROOM" | "KITCHEN" | "BEDROOM" | "BATHROOM";

export const ROOM_DEFS: { type: RoomType; name: string; code: string }[] = [
  { type: "LIVING_ROOM", name: "Living Room", code: "LIV" },
  { type: "KITCHEN", name: "Kitchen", code: "KIT" },
  { type: "BEDROOM", name: "Master Bedroom", code: "BED" },
  { type: "BATHROOM", name: "Bathroom", code: "BATH" },
];

interface TaskDef {
  key: string;
  label: string;
  start: number; // fraction of the room's Interior Finishes slice
  end: number;
}

const TASKS_BY_ROOM_TYPE: Record<RoomType, TaskDef[]> = {
  BATHROOM: [
    { key: "hydraulic", label: "Hydraulic & Electrical Rough-in", start: 0, end: 0.35 },
    { key: "tiling", label: "Bathroom Tiling", start: 0.35, end: 0.7 },
    { key: "painting", label: "Painting & Fixtures", start: 0.7, end: 1.0 },
  ],
  KITCHEN: [
    { key: "hydraulic", label: "Hydraulic & Electrical Rough-in", start: 0, end: 0.35 },
    { key: "tiling", label: "Countertop & Cabinetry Install", start: 0.35, end: 0.7 },
    { key: "painting", label: "Painting & Fixtures", start: 0.7, end: 1.0 },
  ],
  BEDROOM: [
    { key: "flooring", label: "Flooring", start: 0, end: 0.5 },
    { key: "painting", label: "Painting & Final Finish", start: 0.5, end: 1.0 },
  ],
  LIVING_ROOM: [
    { key: "flooring", label: "Flooring", start: 0, end: 0.5 },
    { key: "painting", label: "Painting & Final Finish", start: 0.5, end: 1.0 },
  ],
};

export interface RoomTaskView {
  key: string;
  label: string;
  progressPct: number;
  status: string;
}

export interface RoomView {
  id: string;
  type: RoomType;
  name: string;
  code: string;
  tasks: RoomTaskView[];
  overallProgressPct: number;
  overallStatus: string;
}

export async function getRoomsForUnit(elementId: string, month: number): Promise<RoomView[]> {
  const element = await prisma.element.findUniqueOrThrow({
    where: { id: elementId },
    include: { floor: true, rooms: true },
  });
  if (element.rooms.length === 0) return [];

  const day = month * 30;
  const interiorFinishes = await prisma.activity.findFirst({ where: { towerId: element.towerId, name: "Interior Finishes" } });
  if (!interiorFinishes) return [];

  const scheduleMap = await buildTowerScheduleMap(element.towerId);
  const schedule = scheduleMap.get(interiorFinishes.id);
  if (!schedule) return [];

  const towerFloorsCount = (await prisma.tower.findUniqueOrThrow({ where: { id: element.towerId } })).floorsCount;
  const slip = scheduleSlipDays(schedule, scheduleMap);
  const floorPortion = floorSlice(schedule, element.floor.level - 1, towerFloorsCount);

  return element.rooms.map((room) => {
    const taskDefs = TASKS_BY_ROOM_TYPE[room.type as RoomType] ?? [];
    const tasks: RoomTaskView[] = taskDefs.map((t) => {
      const taskStart = floorPortion.plannedStartDay + floorPortion.plannedDurationDays * t.start;
      const taskDuration = floorPortion.plannedDurationDays * (t.end - t.start);
      const plannedPct = progressAtDay(taskStart, taskDuration, day);
      const actualPct = progressAtDay(taskStart + slip, taskDuration, day);
      return {
        key: t.key,
        label: t.label,
        progressPct: Number(actualPct.toFixed(1)),
        status: deriveStatus(plannedPct, actualPct, day, taskStart + slip),
      };
    });
    const overallProgressPct = tasks.length ? tasks.reduce((s, t) => s + t.progressPct, 0) / tasks.length : 0;
    const overallStatus = tasks.some((t) => t.status === "DELAYED")
      ? "DELAYED"
      : overallProgressPct >= 100
        ? "COMPLETED"
        : overallProgressPct > 0
          ? "IN_PROGRESS"
          : "NOT_STARTED";
    return {
      id: room.id,
      type: room.type as RoomType,
      name: room.name,
      code: room.code,
      tasks,
      overallProgressPct: Number(overallProgressPct.toFixed(1)),
      overallStatus,
    };
  });
}

export async function getRoomDetail(roomId: string, month: number): Promise<RoomView> {
  const room = await prisma.room.findUniqueOrThrow({ where: { id: roomId } });
  const rooms = await getRoomsForUnit(room.elementId, month);
  const found = rooms.find((r) => r.id === roomId);
  if (!found) throw new Error(`Room ${roomId} has no computable schedule (missing Interior Finishes activity).`);
  return found;
}
