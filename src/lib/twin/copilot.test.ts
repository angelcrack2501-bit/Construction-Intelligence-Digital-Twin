import { describe, expect, it, beforeAll } from "vitest";
import { askProject } from "./copilot";
import { getDemoProject } from "./demo-project";

/** Integration tests against the seeded dev database (`npm run db:seed`). */
describe("askProject (integration)", () => {
  let projectId: string;

  beforeAll(async () => {
    const project = await getDemoProject();
    projectId = project.id;
  });

  it("answers a tower-status question with real numbers, not a canned response", async () => {
    const answer = await askProject(projectId, "What is happening with Tower 3?", 6);
    expect(answer.matchedIntent).toBe("TOWER_STATUS");
    expect(answer.evidence).not.toBeNull();
    expect(answer.answer).toMatch(/%/);
  });

  it("routes a what-if question to the simulation engine and labels it as such", async () => {
    const answer = await askProject(projectId, "What happens if Tower 3 is delayed 15 days?", 6);
    expect(answer.matchedIntent).toBe("WHATIF_DELAY");
    expect(answer.answer).toMatch(/SIMULATION/);
  });

  it("gives an honest fallback for a question outside its supported topics, never a fabricated answer", async () => {
    const answer = await askProject(projectId, "What is the meaning of life?", 6);
    expect(answer.matchedIntent).toBe("UNSUPPORTED");
    expect(answer.evidence).toBeNull();
  });

  it("reports critical materials grounded in the material snapshot data", async () => {
    const answer = await askProject(projectId, "Which materials are critical?", 6);
    expect(answer.matchedIntent).toBe("CRITICAL_MATERIALS");
    expect(answer.answer).toMatch(/Rebar/);
  });

  it("returns an honest not-found answer for a tower that doesn't exist", async () => {
    const answer = await askProject(projectId, "What is happening with Tower 9?", 6);
    expect(answer.matchedIntent).toBe("TOWER_STATUS_NOT_FOUND");
  });
});
