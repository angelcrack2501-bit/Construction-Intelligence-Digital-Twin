"use client";

import { useState, type ReactNode } from "react";

export type SidebarTab = "comercial" | "ingenieria";

/**
 * Consolidates every floating control panel that used to sit scattered
 * across the canvas (layers, X-Ray, despiece, acabados, showroom, video)
 * into one collapsible right-side sidebar with two tabs. The outer
 * positioning wrapper is `pointer-events-none` so it never blocks canvas
 * drag/orbit when collapsed or between controls; only the actual panel
 * surface (and the collapse handle) opt back in with `pointer-events-auto`.
 */
export function ControlSidebar({ comercial, ingenieria }: { comercial: ReactNode; ingenieria: ReactNode }) {
  // Collapsed by default so the 3D canvas starts at full width — the sales/engineering
  // controls are one click away via the tab handle, not competing with the model for space.
  const [collapsed, setCollapsed] = useState(true);
  const [tab, setTab] = useState<SidebarTab>("comercial");

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-20 flex items-stretch">
      <button
        onClick={() => setCollapsed((c) => !c)}
        title={collapsed ? "Mostrar panel de control" : "Ocultar panel de control"}
        className="pointer-events-auto my-auto flex h-16 w-6 items-center justify-center self-center rounded-l-lg border border-r-0 border-slate-200 bg-white/95 text-slate-400 shadow-sm hover:bg-slate-50 hover:text-slate-600"
      >
        {collapsed ? "‹" : "›"}
      </button>

      {!collapsed && (
        <div className="pointer-events-auto flex h-full w-80 flex-col border-l border-slate-200 bg-white/97 shadow-xl backdrop-blur-sm">
          <div className="flex shrink-0 border-b border-slate-200">
            <TabButton active={tab === "comercial"} onClick={() => setTab("comercial")}>
              Comercial / Ventas
            </TabButton>
            <TabButton active={tab === "ingenieria"} onClick={() => setTab("ingenieria")}>
              Ingeniería / MEP
            </TabButton>
          </div>
          <div className="flex-1 overflow-y-auto p-4">
            <div className={tab === "comercial" ? "space-y-4" : "hidden"}>{comercial}</div>
            <div className={tab === "ingenieria" ? "space-y-4" : "hidden"}>{ingenieria}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 px-3 py-3 text-xs font-semibold uppercase tracking-wide transition-colors ${
        active ? "border-b-2 border-amber-500 text-amber-600" : "text-slate-400 hover:text-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

/** A labeled group of controls within a sidebar tab — consistent section chrome for every panel. */
export function SidebarSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border border-slate-100 p-3">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">{title}</div>
      {children}
    </div>
  );
}
