"use client";

import { useActionState } from "react";
import Link from "next/link";
import { createProjectAction, type CreateProjectFormState } from "../actions";

const initialState: CreateProjectFormState = {};

export function CreateProjectForm() {
  const [state, formAction, pending] = useActionState(createProjectAction, initialState);

  return (
    <form action={formAction} className="space-y-5 rounded-xl border border-slate-200 bg-white p-6">
      <Field label="Project Name">
        <input name="name" required placeholder="e.g. Riverside Commons" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
      </Field>
      <Field label="Location">
        <input name="city" required placeholder="e.g. Springfield" className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Number of Towers">
          <input name="towersCount" type="number" min={1} max={12} defaultValue={2} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
        </Field>
        <Field label="Floors per Tower">
          <input name="floorsPerTower" type="number" min={1} max={60} defaultValue={10} required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Start Date">
          <input name="startDate" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
        </Field>
        <Field label="Total Budget (USD)">
          <input name="budget" type="number" min={0} step="any" placeholder="e.g. 20000000" required className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none" />
        </Field>
      </div>

      {state.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}

      <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
        <button type="submit" disabled={pending} className="rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-50">
          {pending ? "Generating project…" : "Create Project"}
        </button>
        <Link href="/" className="text-sm font-medium text-slate-500 hover:underline">
          Cancel
        </Link>
      </div>
      <p className="text-xs text-slate-400">
        Generates the full tower/floor/unit structure, an 8-activity construction schedule, MEP network segments, and 12 months of
        deterministic progress data — all on a clean, zero-delay baseline (no injected problems).
      </p>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-slate-500">{label}</span>
      {children}
    </label>
  );
}
