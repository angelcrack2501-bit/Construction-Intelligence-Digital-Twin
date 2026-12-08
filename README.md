# Construction Intelligence — Digital Twin (Proof of Concept)

A functional proof of concept combining a BIM-style 3D digital twin with project
data, an intelligence/findings engine, a rule-based AI copilot, what-if
schedule simulation, and document extraction — in one working application.

**100% fictitious data.** The demo project ("Meridian Towers") and every
number in it are invented for this PoC. No real company's data is used, and
no claim is made that any real company uses this platform.

## Getting started

```bash
npm install
cp .env.example .env   # DATABASE_URL de SQLite local
npm run db:push    # create the local SQLite database from the schema
npm run db:seed    # seed the fictitious Meridian Towers project
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — it redirects to `/overview`.

## Suggested walkthrough (golden path)

1. **Project Overview** — see the fictitious project's overall health, budget, and per-tower progress. Tower 3 is flagged with a schedule deviation.
2. **Digital Twin 3D** — click Tower 3's label, then a floor, then an individual unit. The side panel shows real data pulled from the database for whatever you clicked — not decoration.
3. Drag the **Timeline** to an earlier month and watch every number change — it's driven by real monthly snapshots, not client-side animation.
4. **Project Intelligence** — see the deviation, the critical material, and the cost overrun, each with expandable evidence.
5. **Ask the Project** — try the suggested questions, including the what-if one.
6. **What-If Simulation** — pick a tower, enter a delay, and see the computed (not fabricated) schedule and cost impact.
7. **Document Intelligence** — load a sample document and watch it go through extraction → classification → structuring → validation.

## Architecture notes

- Next.js 16 (App Router) + TypeScript + Tailwind, Prisma + SQLite.
- No LLM anywhere. The Business/Project intelligence, the copilot, and the
  document extractor are deterministic, rule-based engines — see
  `src/lib/twin/`. This is a design choice for demo reliability (offline,
  free, no vendor dependency), not a placeholder for a future API key.
- `src/lib/twin/schedule.ts` is the one shared scheduling engine used by both
  the seed script (to produce the "current" dataset) and the What-If
  simulation (to compute a hypothetical one) — so a simulated baseline always
  matches the real seeded numbers.
- Shared state (selected month/tower/floor/element) lives in the URL query
  string, not client state, so every view is server-rendered from the
  database on each interaction.

## Testing

```bash
npm run lint
npx tsc --noEmit
npm test           # requires the seeded dev database for integration tests
npm run build
```
