"use client";

/**
 * "Profesor / Asistente Técnico" — the pedagogical HMI panel the AXON
 * mission asks for. Two honestly-separated sources of text:
 *  1. The real-time advisory (`generateOperatorAdvisory`) — reads the
 *     CURRENTLY DISPLAYED WorldState every render, strictly OBSERVED/UNKNOWN.
 *  2. Quick-question buttons (`getTechnicalExplanation`) — a `concept`
 *     (static engineering reference text, clearly labeled as such) plus a
 *     `currentState` line grounded in the same live state as (1). The two
 *     are never blended into one paragraph, so a general explanation can
 *     never be mistaken for a live observation.
 */
import { useState } from "react";
import { generateOperatorAdvisory, getTechnicalExplanation, type PlantAlertLevel, type TechnicalTopic } from "@/lib/world-engine/domains/hydrogen-plant";
import type { WorldState } from "@/lib/world-engine/types";

const LEVEL_STYLE: Record<PlantAlertLevel, { ring: string; badge: string; text: string; icon: string; pulse: boolean }> = {
  nominal: { ring: "ring-emerald-500/40", badge: "bg-emerald-500", text: "text-emerald-300", icon: "✅", pulse: false },
  warning: { ring: "ring-amber-500/40", badge: "bg-amber-500", text: "text-amber-300", icon: "⚠️", pulse: false },
  venting: { ring: "ring-orange-500/50", badge: "bg-orange-500", text: "text-orange-300", icon: "🟠", pulse: true },
  critical: { ring: "ring-red-500/60", badge: "bg-red-600", text: "text-red-300", icon: "🚨", pulse: true },
};

const QUICK_QUESTIONS: { topic: TechnicalTopic; label: string }[] = [
  { topic: "protocol", label: "¿Qué debo hacer ahora?" },
  { topic: "interlock", label: "¿Qué es el enclavamiento?" },
  { topic: "relief_valve", label: "¿Válvula de alivio?" },
  { topic: "electrolyzer", label: "¿Por qué sube la temperatura?" },
];

export function HydrogenAvatarPanel({ state }: { state: WorldState }) {
  const advisory = generateOperatorAdvisory(state);
  const style = LEVEL_STYLE[advisory.level];
  const [activeTopic, setActiveTopic] = useState<TechnicalTopic | null>(null);
  const explanation = activeTopic ? getTechnicalExplanation(activeTopic, state) : null;

  return (
    <div className={`rounded-xl border border-slate-800 bg-slate-900/80 p-4 shadow-lg backdrop-blur ring-1 ${style.ring} ${style.pulse ? "animate-pulse" : ""} transition-all duration-500`}>
      <div className="flex items-start gap-3">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg text-white ${style.badge}`}>{style.icon}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Profesor / Asistente Técnico — Planta H2 Verde</div>
          <div className={`text-sm font-bold ${style.text}`}>{advisory.headline}</div>
        </div>
      </div>

      <ul className="mt-3 space-y-1.5 border-t border-slate-800 pt-3 text-xs text-slate-300">
        {advisory.statements.map((s, i) => (
          <li key={i} className="flex gap-1.5">
            <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${s.confidence === "OBSERVED" ? "bg-slate-100 text-slate-900" : "bg-slate-700 text-slate-300"}`}>
              {s.confidence}
            </span>
            <span>{s.text}</span>
          </li>
        ))}
      </ul>

      <div className="mt-3 border-t border-slate-800 pt-3">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Pregúntale al profesor</div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q.topic}
              onClick={() => setActiveTopic(activeTopic === q.topic ? null : q.topic)}
              className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition-colors ${
                activeTopic === q.topic ? "border-teal-500 bg-teal-500/20 text-teal-300" : "border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-200"
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
        {explanation && (
          <div className="mt-2.5 space-y-1.5 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5 text-[11px]">
            <div className="font-semibold text-slate-200">{explanation.title}</div>
            <p className="text-slate-400">
              <span className="mr-1 rounded bg-slate-800 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-400">Concepto</span>
              {explanation.concept}
            </p>
            <p className="text-slate-300">
              <span className="mr-1 rounded bg-slate-100 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-900">Estado actual</span>
              {explanation.currentState}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
