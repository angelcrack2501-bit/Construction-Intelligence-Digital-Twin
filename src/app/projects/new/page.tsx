import Link from "next/link";
import { CreateProjectForm } from "./CreateProjectForm";

export default function NewProjectPage() {
  return (
    <div className="min-h-screen bg-[#f4f5f7]">
      <div className="mx-auto max-w-2xl space-y-6 p-8">
        <div>
          <Link href="/" className="text-xs font-medium text-slate-400 hover:text-amber-600">
            ← All Projects
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Create New Project</h1>
          <p className="mt-1 text-sm text-slate-500">Generates the full Digital Twin structure automatically from these parameters.</p>
        </div>
        <CreateProjectForm />
      </div>
    </div>
  );
}
