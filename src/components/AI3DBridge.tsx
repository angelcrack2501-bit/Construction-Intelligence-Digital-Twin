"use client";

import { useState } from "react";
import { askProjectAction } from "@/app/projects/[projectId]/copilot/actions";
import type { SceneAction } from "./scene-presets";

const EXAMPLE_COMMANDS = ["Piso en madera oscura", "Luz de atardecer", "Llévame a la piscina", "Oculta la capa eléctrica"];

/**
 * Embeds a slice of "Ask the Project" directly in the 3D viewer's sidebar so
 * a natural-language-ish command can drive the live scene instead of only
 * answering questions on the separate Copilot page. Same rule-based parser
 * as the rest of the copilot (see scene-command-parser.ts) — recognizes a
 * bounded vocabulary, not arbitrary phrasing.
 */
export function AI3DBridge({
  projectId,
  month,
  onActions,
  mode,
  selectionLabel,
}: {
  projectId: string;
  month: number;
  onActions: (actions: SceneAction[]) => void;
  /** "exterior": finish actions (floor/wall/cabinetry) don't apply — there's no single unit selected.
   *  "interior": camera-view actions (facade/pool) don't apply — this canvas can't fly around the site. */
  mode: "exterior" | "interior";
  /** Human-readable label for whatever is currently selected (a unit, floor, tower, or MEP segment) — shown so it's explicit, not implicit, that a command like "piso en madera oscura" targets this specific selection. */
  selectionLabel?: string;
}) {
  const [input, setInput] = useState("");
  const [lastAnswer, setLastAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(question: string) {
    if (!question.trim() || loading) return;
    setLoading(true);
    setInput("");
    try {
      const res = await askProjectAction(projectId, question, month);
      if (res.sceneActions?.length) {
        // Finish changes and room selection both need a single unit already open — meaningless from the exterior scene, which has no one unit in scope.
        const requiresUnitSelection = (a: SceneAction) => a.kind === "floor" || a.kind === "wall" || a.kind === "cabinetry" || a.kind === "select-room";
        const applicable = res.sceneActions.filter((a) => (mode === "exterior" ? !requiresUnitSelection(a) : a.kind !== "view"));
        if (applicable.length) onActions(applicable);
        const skipped = res.sceneActions.length - applicable.length;
        setLastAnswer(
          skipped > 0
            ? `${res.answer} (${skipped} acción(es) requieren estar ${mode === "exterior" ? "dentro de una unidad" : "en la vista exterior"})`
            : res.answer
        );
      } else {
        setLastAnswer(res.answer);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className={`rounded-md px-2 py-1 text-[10px] font-medium ${selectionLabel ? "bg-sky-50 text-sky-700" : "bg-slate-50 text-slate-400"}`}>
        {selectionLabel ? `Selección activa: ${selectionLabel}` : "Sin selección — clic en una unidad, piso, torre o tubería"}
      </div>
      <div className="flex flex-wrap gap-1">
        {EXAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            onClick={() => submit(cmd)}
            className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
          >
            {cmd}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="flex gap-1.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ej: piso en madera oscura y luz de atardecer"
          className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-xs focus:border-amber-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="rounded-md bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {loading ? "…" : "Enviar"}
        </button>
      </form>
      {lastAnswer && <p className="text-[10px] leading-tight text-slate-500">{lastAnswer}</p>}
      <p className="text-[10px] leading-tight text-slate-400">Motor por reglas — no es un LLM; reconoce un vocabulario acotado (materiales, luz, vistas, capas MEP).</p>
    </div>
  );
}
