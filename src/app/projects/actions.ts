"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { createProject } from "@/lib/twin/project-factory";

export interface CreateProjectFormState {
  error?: string;
}

export async function createProjectAction(_prevState: CreateProjectFormState, formData: FormData): Promise<CreateProjectFormState> {
  const name = String(formData.get("name") ?? "").trim();
  const city = String(formData.get("city") ?? "").trim();
  const towersCount = Number(formData.get("towersCount"));
  const floorsPerTower = Number(formData.get("floorsPerTower"));
  const startDateStr = String(formData.get("startDate") ?? "");
  const budgetStr = String(formData.get("budget") ?? "");

  if (!name) return { error: "Project name is required." };
  if (!city) return { error: "Location is required." };
  if (!Number.isFinite(towersCount) || towersCount < 1 || towersCount > 12) return { error: "Number of towers must be between 1 and 12." };
  if (!Number.isFinite(floorsPerTower) || floorsPerTower < 1 || floorsPerTower > 60) return { error: "Floors per tower must be between 1 and 60." };
  const startDate = startDateStr ? new Date(startDateStr) : null;
  if (!startDate || Number.isNaN(startDate.getTime())) return { error: "A valid start date is required." };
  const budgetDollars = Number(budgetStr);
  if (!Number.isFinite(budgetDollars) || budgetDollars <= 0) return { error: "Budget must be a positive number." };

  const projectId = await createProject({
    name,
    city,
    towersCount,
    floorsPerTower,
    startDate,
    budgetPlannedCents: BigInt(Math.round(budgetDollars * 100)),
  });

  revalidatePath("/");
  redirect(`/projects/${projectId}/overview`);
}

export async function archiveProjectAction(projectId: string) {
  await prisma.project.update({ where: { id: projectId }, data: { status: "ARCHIVED", archivedAt: new Date() } });
  await prisma.auditLog.create({
    data: { projectId, action: "PROJECT_ARCHIVED", actor: "user", summary: "Project archived (soft delete) — data preserved, hidden from the active list." },
  });
  revalidatePath("/");
}

export async function restoreProjectAction(projectId: string) {
  await prisma.project.update({ where: { id: projectId }, data: { status: "ACTIVE", archivedAt: null } });
  await prisma.auditLog.create({
    data: { projectId, action: "PROJECT_RESTORED", actor: "user", summary: "Project restored from the archive." },
  });
  revalidatePath("/");
}

export async function updateBudgetAction(projectId: string, newBudgetDollars: number) {
  const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId } });
  const oldBudgetCents = project.budgetPlannedCents;
  const newBudgetCents = BigInt(Math.round(newBudgetDollars * 100));
  await prisma.project.update({ where: { id: projectId }, data: { budgetPlannedCents: newBudgetCents } });
  await prisma.auditLog.create({
    data: {
      projectId,
      action: "BUDGET_UPDATED",
      actor: "user",
      summary: `Budget revised from $${(Number(oldBudgetCents) / 100).toLocaleString("en-US")} to $${newBudgetDollars.toLocaleString("en-US")}.`,
      detailJson: JSON.stringify({ oldBudgetCents: Number(oldBudgetCents), newBudgetCents: Number(newBudgetCents) }),
    },
  });
  revalidatePath(`/projects/${projectId}/settings`);
  revalidatePath(`/projects/${projectId}/overview`);
}
