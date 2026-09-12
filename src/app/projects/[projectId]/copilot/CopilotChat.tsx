"use client";

import { useState } from "react";
import { askProjectAction } from "./actions";
import type { CopilotAnswer } from "@/lib/twin/copilot";

const SUGGESTED_QUESTIONS = [
  "What is happening with Tower 3?",
  "Which activities are delayed?",
  "Which materials are critical?",
  "What is the current project progress?",
  "What happens if Tower 3 is delayed 15 days?",
];

interface Exchange {
  question: string;
  answer: CopilotAnswer;
}

export function CopilotChat({ projectId, month }: { projectId: string; month: number }) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<Exchange[]>([]);
  const [loading, setLoading] = useState(false);

  async function ask(question: string) {
    if (!question.trim() || loading) return;
    setLoading(true);
    setInput("");
    try {
      const answer = await askProjectAction(projectId, question, month);
      setHistory((prev) => [...prev, { question, answer }]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col p-8">
      <header>
        <h1 className="text-2xl font-semibold text-slate-900">Ask the Project</h1>
        <p className="mt-1 text-sm text-slate-500">
          A rule-based Q&amp;A engine — not an LLM. Every answer is grounded in the current dataset (Month {month}); it will say so
          honestly when a question is outside what it can answer.
        </p>
      </header>

      <div className="mt-4 flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            onClick={() => ask(q)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="mt-6 flex-1 space-y-4 overflow-y-auto">
        {history.length === 0 && (
          <p className="rounded-xl border border-dashed border-slate-200 bg-white p-8 text-center text-sm text-slate-400">
            Ask a question above, or type your own below.
          </p>
        )}
        {history.map((ex, i) => (
          <div key={i} className="space-y-2">
            <div className="ml-auto max-w-lg rounded-2xl rounded-tr-sm bg-amber-500 px-4 py-2 text-sm font-medium text-slate-900">
              {ex.question}
            </div>
            <div className="mr-auto max-w-xl rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-700">
              <p>{ex.answer.answer}</p>
              {ex.answer.source && <p className="mt-2 text-xs text-slate-400">Source: {ex.answer.source}</p>}
              {ex.answer.evidence && (
                <details className="mt-2 text-xs text-slate-400">
                  <summary className="cursor-pointer select-none hover:text-slate-600">Data used</summary>
                  <pre className="mt-1 overflow-x-auto rounded bg-slate-50 p-2 text-[11px] text-slate-600">
                    {JSON.stringify(ex.answer.evidence, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          </div>
        ))}
        {loading && <div className="mr-auto max-w-xl rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-400">Thinking…</div>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(input);
        }}
        className="mt-4 flex gap-2 border-t border-slate-200 pt-4"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about tower status, delays, materials, or a what-if scenario..."
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
        />
        <button type="submit" disabled={loading} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-amber-400 disabled:opacity-50">
          Ask
        </button>
      </form>
    </div>
  );
}
