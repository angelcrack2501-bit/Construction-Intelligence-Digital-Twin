/**
 * "Ask the Project" — a deterministic, rule-based Q&A engine, NOT an LLM.
 *
 * The brief requires answers grounded EXCLUSIVELY in available data, never
 * invented. A rule-based intent classifier + entity extractor over the real
 * queries/findings/simulation modules guarantees that: every answer is
 * built directly from a query result, and an unrecognized question gets an
 * honest "I can only answer..." rather than a fabricated response.
 */
import { prisma } from "../prisma";
import { getProjectSnapshot, getTowerDetail } from "./queries";
import { getFindings } from "./findings";
import { simulateTowerDelay } from "./simulation";
import { extractTowerNumber } from "./document-extractor";
import { formatCents } from "./format";
import { parseSceneCommand } from "./scene-command-parser";
import type { SceneAction } from "@/components/scene-presets";

export interface CopilotAnswer {
  answer: string;
  evidence: Record<string, unknown> | null;
  source: string | null;
  relatedTowerId?: string;
  matchedIntent: string;
  /** Structured 3D-scene instructions the AI Copilot Bridge should apply — present only when the question was recognized as a scene-control command, not a data question. */
  sceneActions?: SceneAction[];
}

const SUPPORTED_TOPICS =
  "I can answer questions about: overall project progress, a specific tower's status, delayed activities, critical materials, and \"what if Tower X is delayed N days\" simulations. I can also control the 3D viewer — finishes, lighting, camera views, and MEP layers.";

export async function askProject(projectId: string, question: string, month: number): Promise<CopilotAnswer> {
  const q = question.toLowerCase();

  // --- Scene-control command (checked first — distinct vocabulary from the
  // data-question intents below, e.g. "dark wood floor", "sunset light",
  // "take me to the pool"). Multiple actions can be recognized in one
  // sentence; see scene-command-parser.ts for the exact keyword matching. ---
  const sceneCommand = parseSceneCommand(question);
  if (sceneCommand) {
    return {
      answer: `Done — ${sceneCommand.describedActions.join(", ")}.`,
      evidence: null,
      source: "AI Copilot Bridge — rule-based command parser, not an LLM",
      matchedIntent: "SCENE_ACTION",
      sceneActions: sceneCommand.actions,
    };
  }

  // --- What-if simulation (most specific — check first) -----------------
  const whatIfMatch = /(what happens if|simulate|simula|que pasa si)/i.test(q);
  const delayDaysMatch = q.match(/(\d+)\s*(-|\s)?\s*(days?|d[ií]as?)/i);
  const towerNumber = extractTowerNumber(question);
  if (whatIfMatch && delayDaysMatch && towerNumber) {
    const tower = await prisma.tower.findFirst({ where: { projectId, name: { contains: `Tower ${towerNumber}` } } });
    if (!tower) {
      return { answer: `I couldn't find a Tower ${towerNumber} in this project.`, evidence: null, source: null, matchedIntent: "WHATIF_DELAY_NOT_FOUND" };
    }
    const days = Number(delayDaysMatch[1]);
    const result = await simulateTowerDelay(tower.id, days, month);
    return {
      answer: `SIMULATION (not a prediction): ${result.narrative} Estimated cost impact: ~$${formatCents(result.estimatedCostImpactCents)}.`,
      evidence: {
        baselineCompletionDay: result.baseline.projectedCompletionDay,
        simulatedCompletionDay: result.simulated.projectedCompletionDay,
        affectedActivities: result.affectedActivities.map((a) => a.name),
        estimatedCostImpactCents: result.estimatedCostImpactCents,
      },
      source: `What-If simulation on ${result.towerName}, injected at "${result.injectedActivity.name}"`,
      relatedTowerId: tower.id,
      matchedIntent: "WHATIF_DELAY",
    };
  }

  // --- Delayed activities -------------------------------------------------
  if (/delay|retras/i.test(q) && /activit|actividad/i.test(q)) {
    const findings = await getFindings(projectId, month);
    const delayed = findings.filter((f) => f.id.startsWith("activity-delay-") && (!towerNumber || f.towerName?.includes(String(towerNumber))));
    if (delayed.length === 0) {
      return { answer: "No activities are currently delayed based on the latest data.", evidence: { month }, source: `Activity snapshots, Month ${month}`, matchedIntent: "DELAYED_ACTIVITIES" };
    }
    return {
      answer: `${delayed.length} activit${delayed.length === 1 ? "y is" : "ies are"} delayed as of Month ${month}: ${delayed.map((f) => f.title).join("; ")}.`,
      evidence: { delayedActivities: delayed.map((f) => f.evidence) },
      source: `Activity snapshots, Month ${month}`,
      matchedIntent: "DELAYED_ACTIVITIES",
    };
  }

  // --- Critical materials ---------------------------------------------
  if (/critical|cr[ií]tic/i.test(q) && /material/i.test(q)) {
    const findings = await getFindings(projectId, month);
    const materials = findings.filter((f) => f.id.startsWith("material-"));
    if (materials.length === 0) {
      return { answer: "No materials are currently flagged as low or critical.", evidence: { month }, source: `Material snapshots, Month ${month}`, matchedIntent: "CRITICAL_MATERIALS" };
    }
    return {
      answer: `${materials.length} material${materials.length === 1 ? "" : "s"} need attention as of Month ${month}: ${materials.map((f) => f.title).join("; ")}.`,
      evidence: { materials: materials.map((f) => ({ title: f.title, ...f.evidence })) },
      source: `Material snapshots, Month ${month}`,
      matchedIntent: "CRITICAL_MATERIALS",
    };
  }

  // --- Tower status ------------------------------------------------------
  if (towerNumber) {
    const tower = await prisma.tower.findFirst({ where: { projectId, name: { contains: `Tower ${towerNumber}` } } });
    if (!tower) {
      return { answer: `I couldn't find a Tower ${towerNumber} in this project.`, evidence: null, source: null, matchedIntent: "TOWER_STATUS_NOT_FOUND" };
    }
    const detail = await getTowerDetail(tower.id, month);
    const gap = detail.plannedProgressPct - detail.actualProgressPct;
    const openIncidents = detail.incidents.filter((i) => i.status === "OPEN");
    const gapSentence = gap >= 3 ? ` This is ${gap.toFixed(1)} points behind the ${detail.plannedProgressPct.toFixed(1)}% planned.` : " This is on track with the plan.";
    return {
      answer: `${tower.name} is at ${detail.actualProgressPct.toFixed(1)}% actual progress as of Month ${month}.${gapSentence} ${openIncidents.length > 0 ? `${openIncidents.length} open issue(s): ${openIncidents.map((i) => i.title).join("; ")}.` : "No open issues."}`,
      evidence: {
        plannedProgressPct: Number(detail.plannedProgressPct.toFixed(1)),
        actualProgressPct: Number(detail.actualProgressPct.toFixed(1)),
        openIncidents: openIncidents.map((i) => i.title),
        month,
      },
      source: `Tower detail for ${tower.name}, Month ${month}`,
      relatedTowerId: tower.id,
      matchedIntent: "TOWER_STATUS",
    };
  }

  // --- Overall project progress ------------------------------------------
  if (/progress|avance|overall|status of the project/i.test(q)) {
    const snapshot = await getProjectSnapshot(projectId, month);
    return {
      answer: `${snapshot.project.name} is at ${snapshot.overall.actualProgressPct.toFixed(1)}% overall actual progress as of Month ${month} (planned: ${snapshot.overall.plannedProgressPct.toFixed(1)}%). Budget spent: $${formatCents(snapshot.overall.budgetActualCents)} of $${formatCents(snapshot.overall.budgetPlannedCents)} planned to date.`,
      evidence: {
        plannedProgressPct: Number(snapshot.overall.plannedProgressPct.toFixed(1)),
        actualProgressPct: Number(snapshot.overall.actualProgressPct.toFixed(1)),
        budgetPlannedCents: snapshot.overall.budgetPlannedCents,
        budgetActualCents: snapshot.overall.budgetActualCents,
        month,
      },
      source: `Project snapshot, Month ${month}`,
      matchedIntent: "OVERALL_PROGRESS",
    };
  }

  return { answer: `I don't have data to answer that. ${SUPPORTED_TOPICS}`, evidence: null, source: null, matchedIntent: "UNSUPPORTED" };
}
