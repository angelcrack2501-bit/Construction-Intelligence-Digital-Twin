import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    // Several suites are real integration tests against the actual seeded
    // SQLite dev database (project-factory.ts creating a full tower/floor/
    // element/activity tree in multi-project-isolation.test.ts, in
    // particular) — Prisma's engine cold-start plus real disk I/O can
    // exceed Vitest's 10s default hookTimeout on a loaded machine even
    // though the same call finishes in ~4s standalone. This isn't slower
    // because the suite grew; it's that the default was always too tight
    // for a real-DB `beforeAll`, and 10s is a genuinely dangerous margin.
    hookTimeout: 30000,
    testTimeout: 30000,
    // Several suites (scenario.test.ts, versioning.test.ts,
    // multi-project-isolation.test.ts, simulation.test.ts, ...) write to the
    // SAME real SQLite file concurrently when Vitest runs test files in
    // parallel — SQLite serializes writers at the file level, so this is
    // pure lock contention, not a design flaw in any one suite. Running
    // files sequentially trades a few seconds of wall time for eliminating
    // an entire class of flaky "foreign key violation" / timeout failures.
    fileParallelism: false,
  },
});
