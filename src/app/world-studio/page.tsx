import Link from "next/link";
import { listWorldsAction, createWorldAction, seedAxonHydrogenDemoAction, type WorldTemplate } from "./actions";

export const dynamic = "force-dynamic";

const DOMAIN_LABEL: Record<string, string> = {
  world: "Campus genérico",
  "hydrogen-plant": "Planta de Hidrógeno Verde",
  construction: "Construcción",
  creative: "Creative/Robot",
  naval: "Naval",
};

export default async function WorldStudioHomePage() {
  const worlds = await listWorldsAction();

  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      <div className="mx-auto max-w-3xl space-y-8 p-8">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-md bg-indigo-600 text-sm font-bold text-white">AI</div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900">AI World Engine</h1>
              <p className="text-xs text-slate-500">World Studio — mundos simulables, no solo un Digital Twin</p>
            </div>
          </div>
          <Link href="/" className="text-xs font-medium text-slate-400 hover:text-slate-600">
            ← Construction Intelligence
          </Link>
        </header>

        <section className="rounded-xl border-2 border-teal-300 bg-gradient-to-br from-teal-50 to-white p-5 shadow-sm">
          <div className="mb-2 flex items-center gap-2">
            <span className="rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Seminario AXON — UDES</span>
          </div>
          <h2 className="mb-1 text-sm font-semibold text-slate-800">Gemelo Digital: Planta de Hidrógeno Verde</h2>
          <p className="mb-3 text-xs text-slate-600">
            Crea de un clic la planta piloto completa (Electrolizador PEM, Tanque, Válvula de alivio, Compresor, Celda de combustible) con sus dos escenarios pedagógicos YA EJECUTADOS: <strong>Escenario A — Operación Nominal Estable</strong> y{" "}
            <strong>Escenario B — Falla Crítica por Sobrepresión</strong>. Lista para reproducir, comparar y explorar en 3D sin ningún paso adicional.
          </p>
          <form
            action={async () => {
              "use server";
              const result = await seedAxonHydrogenDemoAction();
              if (!("error" in result)) {
                const { redirect } = await import("next/navigation");
                redirect(`/world-studio/${result.world.id}`);
              }
            }}
          >
            <button type="submit" className="w-full rounded-lg bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500">
              ⚡ Generar Demo AXON (planta + 2 escenarios + 2 corridas)
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="mb-2 text-sm font-semibold text-slate-800">Nuevo mundo</h2>
          <p className="mb-3 text-xs text-slate-500">Elige una plantilla determinista para empezar — ambas usan exactamente el mismo motor (World Core), solo cambian las entidades y la física del dominio.</p>
          <form
            action={async (formData: FormData) => {
              "use server";
              const name = String(formData.get("name") ?? "");
              const template = String(formData.get("template") ?? "campus") as WorldTemplate;
              const result = await createWorldAction(name, template);
              if (!("error" in result)) {
                const { redirect } = await import("next/navigation");
                redirect(`/world-studio/${result.world.id}`);
              }
            }}
            className="flex flex-wrap gap-2"
          >
            <input name="name" placeholder="Nombre del mundo, p. ej. 'Campus Demo'" className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm" required />
            <select name="template" className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="campus">AI World Campus</option>
              <option value="hydrogen-plant">Planta de Hidrógeno Verde</option>
            </select>
            <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500">
              Crear mundo
            </button>
          </form>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-400">Mundos existentes ({worlds.length})</h2>
          {worlds.length === 0 ? (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-400">Sin mundos todavía — crea el primero arriba.</p>
          ) : (
            <div className="space-y-2">
              {worlds.map((w) => (
                <Link key={w.id} href={`/world-studio/${w.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:shadow-md">
                  <div className="text-sm font-semibold text-slate-900">{w.name}</div>
                  <div className="text-xs text-slate-400">
                    dominio: {DOMAIN_LABEL[w.domain] ?? w.domain} · creado {new Date(w.createdAt).toLocaleString()}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
