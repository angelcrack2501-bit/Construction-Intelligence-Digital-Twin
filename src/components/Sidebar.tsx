"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

function navItems(projectId: string) {
  return [
    { href: `/projects/${projectId}/overview`, label: "Project Overview", hint: "Dashboard" },
    { href: `/projects/${projectId}/twin`, label: "Digital Twin 3D", hint: "Towers, floors, units" },
    { href: `/projects/${projectId}/design-studio`, label: "Design Studio", hint: "Conversational design" },
    { href: `/projects/${projectId}/assets`, label: "Diseños y Levantamientos", hint: "Modelo real, fotos, dron" },
    { href: `/projects/${projectId}/intelligence`, label: "Project Intelligence", hint: "Findings" },
    { href: `/projects/${projectId}/copilot`, label: "Ask the Project", hint: "AI Copilot" },
    { href: `/projects/${projectId}/simulation`, label: "What-If Simulation", hint: "Schedule impact" },
    { href: `/projects/${projectId}/documents`, label: "Document Intelligence", hint: "Upload & extract" },
    { href: `/projects/${projectId}/settings`, label: "Settings & Audit", hint: "Budget, archive, history" },
  ];
}

export function Sidebar({ projectId, projectName }: { projectId: string; projectName: string }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const month = searchParams.get("month");

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-[#0b1220]">
      <div className="flex items-center gap-2 border-b border-white/10 px-5 py-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-amber-500 text-sm font-bold text-slate-900">
          CI
        </div>
        <div>
          <div className="text-sm font-semibold text-white">Construction Intelligence</div>
          <div className="text-xs text-slate-400">Digital Twin PoC</div>
        </div>
      </div>

      <Link href="/" className="border-b border-white/10 px-5 py-3 text-xs font-medium text-slate-400 hover:text-amber-400">
        ← All Projects
      </Link>
      <div className="border-b border-white/10 px-5 py-3">
        <div className="truncate text-sm font-semibold text-white" title={projectName}>
          {projectName}
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4">
        {navItems(projectId).map((item) => {
          const active = pathname === item.href;
          const href = month && item.href.endsWith("/settings") === false ? `${item.href}?month=${month}` : item.href;
          return (
            <Link
              key={item.href}
              href={href}
              className={`block rounded-lg px-3 py-2.5 text-sm transition-colors ${
                active ? "bg-amber-500/10 text-amber-400 font-medium" : "text-slate-300 hover:bg-white/5 hover:text-white"
              }`}
            >
              <div>{item.label}</div>
              <div className={`text-xs ${active ? "text-amber-500/70" : "text-slate-500"}`}>{item.hint}</div>
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-white/10 px-5 py-4 text-xs text-slate-500">100% fictitious demo data.</div>
    </aside>
  );
}
