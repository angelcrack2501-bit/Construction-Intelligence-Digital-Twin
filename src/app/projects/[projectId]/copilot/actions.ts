"use server";

import { askProject, type CopilotAnswer } from "@/lib/twin/copilot";

export async function askProjectAction(projectId: string, question: string, month: number): Promise<CopilotAnswer> {
  return askProject(projectId, question, month);
}
