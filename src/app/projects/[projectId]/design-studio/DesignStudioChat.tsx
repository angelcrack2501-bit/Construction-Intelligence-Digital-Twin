"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  submitDesignTurnAction,
  approveDesignAction,
  rejectDesignAction,
  getDesignHistoryAction,
  generateGeometryAction,
  type DesignTurnResult,
  type GeometryGenerationOutcome,
} from "./actions";
import { listWorldsAction, addDesignToWorldAction } from "@/app/world-studio/actions";
import type { WorldRecord } from "@/lib/world-engine/types";
import type { DesignRecord } from "@/lib/design-engine/versioning";
import { GeneratedModelViewer } from "./GeneratedModelViewer";

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
  previewSvg?: string;
}

const EXAMPLES = ["Quiero un apartamento de 3 habitaciones en 8x15 metros", "Haz la sala más grande", "La cocina más pequeña"];

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-600",
  REVIEW: "bg-amber-100 text-amber-700",
  APPROVED: "bg-emerald-100 text-emerald-700",
  REJECTED: "bg-red-100 text-red-700",
};

export function DesignStudioChat({
  projectId,
  existingDesigns,
}: {
  projectId: string;
  existingDesigns: (DesignRecord & { previewSvg: string })[];
}) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeDesign, setActiveDesign] = useState<DesignTurnResult["design"] | null>(existingDesigns[0] ?? null);
  const [activePreview, setActivePreview] = useState<string | null>(existingDesigns[0]?.previewSvg ?? null);
  const [history, setHistory] = useState<DesignRecord[]>([]);
  const [genResult, setGenResult] = useState<GeometryGenerationOutcome | null>(null);
  const [genError, setGenError] = useState<string | null>(null);
  const [genLoading, setGenLoading] = useState(false);
  const [worlds, setWorlds] = useState<WorldRecord[] | null>(null);
  const [selectedWorldId, setSelectedWorldId] = useState("");
  const [addToWorldStatus, setAddToWorldStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [addingToWorld, setAddingToWorld] = useState(false);

  useEffect(() => {
    if (genResult && worlds === null) {
      listWorldsAction().then(setWorlds);
    }
  }, [genResult, worlds]);

  async function addToWorld() {
    if (!activeDesign || !selectedWorldId) return;
    setAddingToWorld(true);
    setAddToWorldStatus(null);
    try {
      const result = await addDesignToWorldAction(selectedWorldId, activeDesign.id);
      setAddToWorldStatus("error" in result ? { kind: "error", text: result.error } : { kind: "ok", text: `Agregado — versión ${result.snapshot.version} del mundo.` });
    } finally {
      setAddingToWorld(false);
    }
  }

  async function submit() {
    const text = input.trim();
    if (!text || loading) return;
    setLoading(true);
    setInput("");
    setTurns((prev) => [...prev, { role: "user", text }]);
    try {
      const result = await submitDesignTurnAction(projectId, text, activeDesign?.id);
      if ("error" in result) {
        setTurns((prev) => [...prev, { role: "assistant", text: result.error }]);
        return;
      }
      setActiveDesign(result.design);
      setActivePreview(result.previewSvg);
      setGenResult(null);
      setGenError(null);
      setTurns((prev) => [
        ...prev,
        {
          role: "assistant",
          text: activeDesign
            ? `Listo — versión ${result.design.version} (${result.design.changeSummary ?? "revisión"}).`
            : `Diseño creado: "${result.design.name}" — versión 1 (DRAFT).`,
          previewSvg: result.previewSvg,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function approve() {
    if (!activeDesign) return;
    const updated = await approveDesignAction(projectId, activeDesign.id);
    setActiveDesign(updated);
    setTurns((prev) => [...prev, { role: "assistant", text: `Diseño aprobado (versión ${updated.version}). Queda como referencia estable.` }]);
  }

  async function reject() {
    if (!activeDesign) return;
    const updated = await rejectDesignAction(projectId, activeDesign.id);
    setActiveDesign(updated);
    setTurns((prev) => [...prev, { role: "assistant", text: `Diseño rechazado (versión ${updated.version}).` }]);
  }

  async function loadHistory() {
    if (!activeDesign) return;
    setHistory(await getDesignHistoryAction(activeDesign.id));
  }

  function startNew() {
    setActiveDesign(null);
    setActivePreview(null);
    setHistory([]);
    setGenResult(null);
    setGenError(null);
    setTurns((prev) => [...prev, { role: "assistant", text: "Empezando un diseño nuevo — describe la idea." }]);
  }

  async function generate3D() {
    if (!activeDesign) return;
    setGenLoading(true);
    setGenError(null);
    try {
      const result = await generateGeometryAction(activeDesign.id);
      if ("error" in result) {
        setGenError(result.error);
        setGenResult(null);
      } else {
        setGenResult(result);
      }
    } finally {
      setGenLoading(false);
    }
  }

  const canRevise = activeDesign && activeDesign.status !== "APPROVED" && activeDesign.status !== "REJECTED";

  return (
    <div className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
      <div className="flex flex-col rounded-xl border border-slate-200 bg-white">
        <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: 420 }}>
          {turns.length === 0 && (
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setInput(ex)}
                  className="rounded-full border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}
          {turns.map((t, i) => (
            <div key={i} className={`rounded-lg px-3 py-2 text-sm ${t.role === "user" ? "ml-8 bg-slate-800 text-white" : "mr-8 bg-slate-100 text-slate-700"}`}>
              {t.text}
            </div>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="flex gap-2 border-t border-slate-200 p-3"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={canRevise || !activeDesign ? "Describe o revisa el diseño…" : "Este diseño ya está cerrado — empieza uno nuevo"}
            disabled={!!activeDesign && !canRevise}
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none disabled:bg-slate-50"
          />
          <button
            type="submit"
            disabled={loading || (!!activeDesign && !canRevise)}
            className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? "…" : "Enviar"}
          </button>
        </form>
      </div>

      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          {activeDesign ? (
            <>
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-800">{activeDesign.name}</div>
                  <div className="text-xs text-slate-400">
                    v{activeDesign.version} · {activeDesign.domain}/{activeDesign.type}
                  </div>
                </div>
                <span className={`rounded-full px-2 py-1 text-[11px] font-semibold ${STATUS_STYLES[activeDesign.status]}`}>{activeDesign.status}</span>
              </div>
              {activePreview && (
                <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50" dangerouslySetInnerHTML={{ __html: activePreview }} />
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {canRevise && (
                  <>
                    <button onClick={approve} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500">
                      Aprobar
                    </button>
                    <button onClick={reject} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500">
                      Rechazar
                    </button>
                  </>
                )}
                <button onClick={loadHistory} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200">
                  Ver versiones
                </button>
                <button onClick={startNew} className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200">
                  Nuevo diseño
                </button>
              </div>
              {activeDesign.status === "APPROVED" && (
                <div className="mt-3 space-y-2">
                  <button
                    onClick={generate3D}
                    disabled={genLoading}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                  >
                    {genLoading ? "Generando en Blender…" : "Generar 3D Real (Blender)"}
                  </button>
                  {genError && <p className="text-[11px] leading-tight text-red-600">{genError}</p>}
                  {genResult && (
                    <div className="space-y-2">
                      <p className="text-[11px] leading-tight text-emerald-600">
                        GLB real generado — {genResult.objectCount} objetos · asset v{genResult.assetVersion} · {genResult.generator}
                      </p>
                      <GeneratedModelViewer url={genResult.glbUrl} />
                      <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <div className="mb-1.5 text-[11px] font-semibold text-slate-500">Agregar este diseño a un Mundo (World Studio)</div>
                        {worlds === null ? (
                          <p className="text-[11px] text-slate-400">Cargando mundos…</p>
                        ) : worlds.length === 0 ? (
                          <p className="text-[11px] text-slate-400">
                            No hay mundos todavía —{" "}
                            <Link href="/world-studio" className="text-amber-600 hover:underline">
                              crea uno en World Studio
                            </Link>
                            .
                          </p>
                        ) : (
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={selectedWorldId}
                              onChange={(e) => setSelectedWorldId(e.target.value)}
                              className="rounded border border-slate-300 px-2 py-1 text-[11px]"
                            >
                              <option value="">Elegir mundo…</option>
                              {worlds.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.name}
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={addToWorld}
                              disabled={!selectedWorldId || addingToWorld}
                              className="rounded bg-indigo-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                            >
                              {addingToWorld ? "Agregando…" : "Agregar"}
                            </button>
                            {selectedWorldId && addToWorldStatus?.kind === "ok" && (
                              <Link href={`/world-studio/${selectedWorldId}`} className="text-[11px] text-amber-600 hover:underline">
                                Ver en World Studio →
                              </Link>
                            )}
                          </div>
                        )}
                        {addToWorldStatus && (
                          <p className={`mt-1 text-[11px] ${addToWorldStatus.kind === "ok" ? "text-emerald-600" : "text-red-600"}`}>{addToWorldStatus.text}</p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-400">Sin diseño activo — describe una idea para empezar.</p>
          )}
        </div>

        {history.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Historial de versiones</div>
            <div className="space-y-1.5">
              {history.map((h) => (
                <div key={h.id} className="flex items-center justify-between text-xs">
                  <span className="text-slate-600">
                    v{h.version} {h.changeSummary ? `— ${h.changeSummary}` : ""}
                  </span>
                  <span className={`rounded-full px-1.5 py-0.5 font-semibold ${STATUS_STYLES[h.status]}`}>{h.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {existingDesigns.length > 0 && !activeDesign && (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Diseños existentes en este proyecto</div>
            <div className="space-y-1.5">
              {existingDesigns.map((d) => (
                <button
                  key={d.id}
                  onClick={() => {
                    setActiveDesign(d);
                    setActivePreview(d.previewSvg);
                    setGenResult(null);
                    setGenError(null);
                  }}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-slate-50"
                >
                  <span className="text-slate-600">
                    {d.name} (v{d.version})
                  </span>
                  <span className={`rounded-full px-1.5 py-0.5 font-semibold ${STATUS_STYLES[d.status]}`}>{d.status}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
