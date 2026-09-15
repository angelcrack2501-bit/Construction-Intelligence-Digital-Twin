"use client";

/**
 * "Jerarquía de Equipos" — the equipment tree the reference industrial
 * suites (Digital Twin Composer, Tecnomatix) always show on the left. Every
 * row is a REAL WorldEntity from the currently displayed state — clicking
 * one calls the SAME `onSelect` the 3D viewer already wires to
 * `selectedId`, so selecting here highlights the actual entity in the
 * scene (and vice versa), not a decorative list disconnected from the 3D.
 */
import { H2_TYPE_ICON, H2_STATUS_COLOR, H2_STATUS_LABEL } from "../hydrogen-visual-tokens";
import type { WorldEntity } from "@/lib/world-engine/types";

export function StageHierarchyPanel({ entities, selectedId, onSelect }: { entities: WorldEntity[]; selectedId: string | null; onSelect: (id: string) => void }) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-800 bg-slate-900/70 backdrop-blur">
      <div className="border-b border-slate-800 px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Jerarquía de Equipos</div>
      <div className="flex-1 space-y-0.5 overflow-y-auto p-2">
        {entities.map((e) => {
          const status = typeof e.properties.status === "string" ? e.properties.status : undefined;
          const dotColor = status ? H2_STATUS_COLOR[status] : undefined;
          return (
            <button
              key={e.id}
              onClick={() => onSelect(e.id)}
              className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors ${
                selectedId === e.id ? "bg-teal-500/20 text-teal-300 ring-1 ring-teal-500/40" : "text-slate-300 hover:bg-slate-800/80"
              }`}
              title={status ? H2_STATUS_LABEL[status] ?? status : undefined}
            >
              <span className="text-sm">{H2_TYPE_ICON[e.type] ?? "▪"}</span>
              <span className="flex-1 truncate">{e.name}</span>
              {dotColor && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: dotColor, boxShadow: `0 0 6px ${dotColor}` }} />}
            </button>
          );
        })}
        {entities.length === 0 && <p className="px-2 py-4 text-center text-[11px] text-slate-500">Sin entidades en este mundo.</p>}
      </div>
    </div>
  );
}
