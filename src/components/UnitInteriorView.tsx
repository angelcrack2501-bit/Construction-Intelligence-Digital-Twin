"use client";

import { useState } from "react";
import { UnitInteriorScene } from "./UnitInteriorScene";
import { useTwinSelect } from "./use-twin-select";
import type { RoomView } from "@/lib/twin/rooms";
import { WALL_COLORS, FLOOR_TYPES, CABINETRY_FINISHES, type FinishSelection } from "@/lib/twin/finish-selection";
import { WALL_COLOR_HEX, FLOOR_COLOR_HEX, CABINETRY_COLOR_HEX } from "@/lib/twin/finish-colors";
import { saveFinishSelectionAction } from "@/app/projects/[projectId]/twin/actions";

export function UnitInteriorView({
  unitId,
  unitName,
  rooms,
  initialFinish,
  selectedRoomId,
}: {
  unitId: string;
  unitName: string;
  rooms: RoomView[];
  initialFinish: FinishSelection;
  selectedRoomId?: string;
}) {
  const select = useTwinSelect();
  const [finish, setFinish] = useState<FinishSelection>(initialFinish);
  const [saving, setSaving] = useState(false);

  function updateFinish(patch: Partial<FinishSelection>) {
    const next = { ...finish, ...patch };
    setFinish(next); // instant material update — Three.js re-renders immediately from this state
    setSaving(true);
    saveFinishSelectionAction(unitId, next).finally(() => setSaving(false));
  }

  return (
    <>
      <UnitInteriorScene rooms={rooms} finish={finish} selectedRoomId={selectedRoomId} />

      <button
        onClick={() => select({ element: undefined, room: undefined, floor: undefined })}
        className="pointer-events-auto absolute left-4 top-4 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-md hover:bg-slate-50"
      >
        ← Back to Overview
      </button>

      <div className="pointer-events-none absolute left-4 bottom-4 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-500 shadow-sm">
        {unitName} — Interior View · Drag to rotate · Scroll to zoom · Click a room
      </div>

      <div className="pointer-events-auto absolute right-4 top-4 w-64 space-y-3 rounded-lg bg-white/95 p-4 text-xs shadow-md">
        <div className="flex items-center justify-between">
          <span className="font-semibold uppercase tracking-wide text-slate-400">Finish Customization</span>
          {saving && <span className="text-[10px] text-amber-500">Saving…</span>}
        </div>

        <SwatchGroup
          label="Wall Color"
          options={WALL_COLORS}
          selected={finish.wallColor}
          colorMap={WALL_COLOR_HEX}
          onSelect={(v) => updateFinish({ wallColor: v })}
        />
        <SwatchGroup
          label="Floor Type"
          options={FLOOR_TYPES}
          selected={finish.floorType}
          colorMap={FLOOR_COLOR_HEX}
          onSelect={(v) => updateFinish({ floorType: v })}
        />
        <SwatchGroup
          label="Cabinetry Finish"
          options={CABINETRY_FINISHES}
          selected={finish.cabinetryFinish}
          colorMap={CABINETRY_COLOR_HEX}
          onSelect={(v) => updateFinish({ cabinetryFinish: v })}
        />
        <p className="text-[10px] text-slate-400">Cosmetic only — never affects cost or schedule data.</p>
      </div>
    </>
  );
}

function SwatchGroup<T extends string>({
  label,
  options,
  selected,
  colorMap,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  colorMap: Record<T, string>;
  onSelect: (v: T) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 font-medium text-slate-500">{label}</div>
      <div className="flex gap-2">
        {options.map((opt) => (
          <button
            key={opt}
            onClick={() => onSelect(opt)}
            title={opt}
            className={`h-7 w-7 rounded-full border-2 transition-transform ${selected === opt ? "scale-110 border-amber-500" : "border-slate-200"}`}
            style={{ background: colorMap[opt] }}
          />
        ))}
      </div>
      <div className="mt-1 text-[10px] text-slate-400">{selected}</div>
    </div>
  );
}
