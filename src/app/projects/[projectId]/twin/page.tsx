import Link from "next/link";
import { getProjectOrThrow } from "@/lib/twin/demo-project";
import { resolveMonth } from "@/lib/twin/resolve-month";
import { getTowerTwinModel, getTowerDetail, getFloorDetail, getElementDetail } from "@/lib/twin/queries";
import { getMepSegmentsForTower, getMepSegmentDetail } from "@/lib/twin/mep";
import { getRoomsForUnit, getRoomDetail } from "@/lib/twin/rooms";
import { getFinishSelection } from "@/lib/twin/finish-selection";
import { TimelineBar } from "@/components/TimelineBar";
import { TwinScene, type UnitInteriorData } from "@/components/TwinScene";
import { StatusBadge } from "@/components/badges";
import { formatUsd } from "@/lib/twin/format";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

interface Params {
  month?: string;
  tower?: string;
  floor?: string;
  element?: string;
  mep?: string;
  room?: string;
}

export default async function TwinPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<Params> }) {
  const { projectId } = await params;
  const { month: monthParam, tower: towerId, floor: floorId, element: elementId, mep: mepId, room: roomId } = await searchParams;
  const project = await getProjectOrThrow(projectId);
  const month = resolveMonth(monthParam, project.currentMonth, 0);
  const siteOnly = month === 0;

  const towers = await prisma.tower.findMany({ where: { projectId: project.id }, orderBy: { sortOrder: "asc" } });
  const twinModels = siteOnly ? [] : await Promise.all(towers.map((t) => getTowerTwinModel(t.id, month)));
  const mepSegmentsByTower: Record<string, Awaited<ReturnType<typeof getMepSegmentsForTower>>> = {};
  for (const t of towers) {
    mepSegmentsByTower[t.id] = await getMepSegmentsForTower(t.id, month);
  }
  const realDesignAssets = siteOnly
    ? []
    : await prisma.projectAsset.findMany({
        where: { projectId: project.id, category: "MODEL_3D", showInTwin: true },
        select: { id: true, filePath: true, sourceFilename: true, relatedTowerId: true },
      });

  let unitInterior: UnitInteriorData | null = null;
  if (elementId) {
    const element = await prisma.element.findUnique({ where: { id: elementId }, select: { type: true, name: true } });
    if (element?.type === "UNIT") {
      const [rooms, finish] = await Promise.all([getRoomsForUnit(elementId, month), getFinishSelection(elementId)]);
      unitInterior = { unitId: elementId, unitName: element.name, rooms, finish };
    }
  }

  return (
    <div className="flex flex-1 flex-col">
      <TimelineBar month={month} minMonth={0} />
      <div className="flex flex-1 overflow-hidden">
        <div className="relative flex-1">
          <TwinScene
            projectId={projectId}
            towers={twinModels}
            mepSegmentsByTower={mepSegmentsByTower}
            month={month}
            selectedTowerId={towerId}
            selectedFloorId={floorId}
            selectedElementId={elementId}
            selectedMepId={mepId}
            selectedRoomId={roomId}
            unitInterior={unitInterior}
            realDesignAssets={realDesignAssets}
          />
          {!siteOnly && !unitInterior && <Legend />}
          {!unitInterior && (
            <div className="pointer-events-none absolute left-4 top-4 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-500 shadow-sm">
              {siteOnly ? "Site preparation — drag to rotate · scroll to zoom" : "Drag to rotate · Scroll to zoom · Click a tower, floor, unit, or pipe run"}
            </div>
          )}
        </div>
        <aside className="w-96 shrink-0 overflow-y-auto border-l border-slate-200 bg-white p-5">
          {unitInterior && roomId ? (
            <RoomPanel roomId={roomId} month={month} />
          ) : mepId ? (
            <MepPanel mepId={mepId} month={month} />
          ) : elementId ? (
            <ElementPanel elementId={elementId} month={month} />
          ) : floorId ? (
            <FloorPanel floorId={floorId} month={month} />
          ) : towerId ? (
            <TowerPanel towerId={towerId} month={month} projectId={projectId} />
          ) : siteOnly ? (
            <SitePanel />
          ) : (
            <EmptyPanel />
          )}
        </aside>
      </div>
    </div>
  );
}

function SitePanel() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <p className="text-sm font-medium text-slate-600">Month 0 — Site preparation</p>
      <p className="mt-1 text-xs text-slate-400">
        No structure exists yet — this is the empty lot before excavation is complete. The underground electrical and hydrosanitary
        mains are already shown (toggle the network layers, top right). Move the timeline to Month 1 or later to watch the towers
        rise floor by floor.
      </p>
    </div>
  );
}

function Legend() {
  const items = [
    { label: "Finished facade", swatch: <span className="h-2.5 w-2.5 rounded-sm border border-sky-300" style={{ background: "#f1ece0" }} /> },
    { label: "Raw concrete (in progress)", swatch: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#a8a29e" }} /> },
    { label: "Raw concrete, delayed", swatch: <span className="h-2.5 w-2.5 rounded-sm ring-2 ring-red-400" style={{ background: "#a8a29e" }} /> },
    { label: "Not started (ghost)", swatch: <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-slate-400 bg-transparent" /> },
    { label: "Electrical network", swatch: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#f97316" }} /> },
    { label: "Hydrosanitary network", swatch: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: "#2563eb" }} /> },
  ];
  return (
    <div className="pointer-events-none absolute bottom-4 left-4 flex flex-wrap gap-3 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-600 shadow-sm">
      {items.map((it) => (
        <div key={it.label} className="flex items-center gap-1.5">
          {it.swatch}
          {it.label}
        </div>
      ))}
    </div>
  );
}

function EmptyPanel() {
  return (
    <div className="flex h-full flex-col items-center justify-center text-center">
      <p className="text-sm font-medium text-slate-600">Nothing selected</p>
      <p className="mt-1 text-xs text-slate-400">
        Click a tower label, a floor slab, an individual unit, or a pipe/conduit run in the 3D twin to see its real data here.
      </p>
    </div>
  );
}

async function TowerPanel({ towerId, month, projectId }: { towerId: string; month: number; projectId: string }) {
  const detail = await getTowerDetail(towerId, month);
  const gap = detail.plannedProgressPct - detail.actualProgressPct;
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-amber-500">Tower</p>
        <h2 className="text-lg font-semibold text-slate-900">{detail.name}</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Actual Progress" value={`${detail.actualProgressPct.toFixed(1)}%`} warn={gap >= 3} />
        <Stat label="Planned Progress" value={`${detail.plannedProgressPct.toFixed(1)}%`} />
        <Stat label="Budget Spent" value={formatUsd(detail.budgetActualCents)} />
        <Stat label="Budget Planned" value={formatUsd(detail.budgetPlannedCents)} />
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Activities</h3>
        <ul className="space-y-1.5">
          {detail.activities.map((a) => (
            <li key={a.id} className="flex items-center justify-between rounded-md border border-slate-100 px-2.5 py-1.5 text-xs">
              <span className="text-slate-700">{a.name}</span>
              <StatusBadge status={a.status} />
            </li>
          ))}
        </ul>
      </div>
      {detail.incidents.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Incidents</h3>
          <ul className="space-y-1.5">
            {detail.incidents.map((i) => (
              <li key={i.id} className="rounded-md border border-slate-100 px-2.5 py-1.5 text-xs">
                <div className="font-medium text-slate-700">{i.title}</div>
                <div className="text-slate-400">Month {i.month} · {i.severity} · {i.status}</div>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Link href={`/projects/${projectId}/intelligence?month=${month}`} className="block text-center text-xs font-medium text-amber-600 hover:underline">
        View full findings for this tower →
      </Link>
    </div>
  );
}

async function FloorPanel({ floorId, month }: { floorId: string; month: number }) {
  const detail = await getFloorDetail(floorId, month);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-amber-500">Floor</p>
        <h2 className="text-lg font-semibold text-slate-900">{detail.towerName} — {detail.name}</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Avg. Unit Progress" value={`${detail.actualProgressPct.toFixed(1)}%`} />
        <div>
          <div className="text-xs font-medium text-slate-400">Status</div>
          <div className="mt-1"><StatusBadge status={detail.status} /></div>
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Elements on this floor</h3>
        <ul className="space-y-1.5">
          {detail.cells.map((c) => (
            <li key={c.id} className="flex items-center justify-between rounded-md border border-slate-100 px-2.5 py-1.5 text-xs">
              <div>
                <span className="text-slate-700">{c.name}</span>
                <span className="ml-1 text-slate-400">({c.code})</span>
              </div>
              <StatusBadge status={c.status} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

async function ElementPanel({ elementId, month }: { elementId: string; month: number }) {
  const detail = await getElementDetail(elementId, month);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-amber-500">Element — {detail.type.replace("_", " ")}</p>
        <h2 className="text-lg font-semibold text-slate-900">{detail.name}</h2>
        <p className="text-xs text-slate-400">{detail.code} · {detail.location}</p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Floor" value={detail.floorName} />
        <Stat label="Progress" value={`${detail.progressPct.toFixed(1)}%`} />
        <div>
          <div className="text-xs font-medium text-slate-400">Status</div>
          <div className="mt-1"><StatusBadge status={detail.status} /></div>
        </div>
        <Stat label="Área" value={detail.areaM2 != null ? `${detail.areaM2} m²` : `${detail.plannedQuantity} ${detail.quantityUnit}`} />
        <Stat label="Material" value={detail.primaryMaterial} small />
      </div>
      {(detail.mepLayers.electrical || detail.mepLayers.hydro) && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Capas MEP en este piso</h3>
          <ul className="space-y-1.5">
            {detail.mepLayers.electrical && (
              <li className="flex items-center justify-between rounded-md border border-slate-100 px-2.5 py-1.5 text-xs">
                <span className="text-slate-700">Eléctrica — {detail.mepLayers.electrical.progressPct.toFixed(0)}%</span>
                <StatusBadge status={detail.mepLayers.electrical.status} />
              </li>
            )}
            {detail.mepLayers.hydro && (
              <li className="flex items-center justify-between rounded-md border border-slate-100 px-2.5 py-1.5 text-xs">
                <span className="text-slate-700">Hidrosanitaria — {detail.mepLayers.hydro.progressPct.toFixed(0)}%</span>
                <StatusBadge status={detail.mepLayers.hydro.status} />
              </li>
            )}
          </ul>
        </div>
      )}
      <div className="space-y-2 border-t border-slate-100 pt-4 text-xs">
        <Row label="Associated activity" value={detail.activity?.name ?? "—"} />
        <Row label="Prerequisite" value={detail.prerequisite ? `${detail.prerequisite.name} (${detail.prerequisite.status})` : "None"} />
        <Row label="Next activity" value={detail.nextActivity ? `${detail.nextActivity.name} (${detail.nextActivity.status})` : "None scheduled"} />
      </div>
      {detail.relatedDocuments.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Related Documents</h3>
          <ul className="space-y-1">
            {detail.relatedDocuments.map((d) => (
              <li key={d.id} className="text-xs text-slate-600">{d.type} — {d.title}</li>
            ))}
          </ul>
        </div>
      )}
      <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
        This is the difference between a 3D model and a Digital Twin: this box isn&apos;t decoration — it carries real project data.
      </p>
    </div>
  );
}

const SEGMENT_TYPE_LABEL: Record<string, string> = {
  UNDERGROUND_MAIN: "Underground service main",
  VERTICAL_SHAFT: "Vertical shaft (buitrón)",
  FLOOR_CONDUIT: "Floor conduit / piping run",
  PANEL: "Distribution panel",
};

const ROOM_TYPE_LABEL: Record<string, string> = {
  LIVING_ROOM: "Living Room",
  KITCHEN: "Kitchen",
  BEDROOM: "Master Bedroom",
  BATHROOM: "Bathroom",
};

async function RoomPanel({ roomId, month }: { roomId: string; month: number }) {
  const room = await getRoomDetail(roomId, month);
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-amber-500">Room — {ROOM_TYPE_LABEL[room.type] ?? room.type}</p>
        <h2 className="text-lg font-semibold text-slate-900">{room.name}</h2>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Overall Progress" value={`${room.overallProgressPct.toFixed(1)}%`} />
        <div>
          <div className="text-xs font-medium text-slate-400">Status</div>
          <div className="mt-1"><StatusBadge status={room.overallStatus} /></div>
        </div>
      </div>
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Trade Tasks</h3>
        <ul className="space-y-1.5">
          {room.tasks.map((t) => (
            <li key={t.key} className="rounded-md border border-slate-100 px-2.5 py-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-700">{t.label}</span>
                <StatusBadge status={t.status} />
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full rounded-full bg-amber-500" style={{ width: `${t.progressPct}%` }} />
              </div>
              <div className="mt-0.5 text-right text-slate-400">{t.progressPct.toFixed(0)}%</div>
            </li>
          ))}
        </ul>
      </div>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Each task&apos;s progress is derived from this floor&apos;s slice of the tower&apos;s real Interior Finishes schedule — not a
        separately invented number.
      </p>
    </div>
  );
}

async function MepPanel({ mepId, month }: { mepId: string; month: number }) {
  const detail = await getMepSegmentDetail(mepId, month);
  const networkLabel = detail.networkType === "ELECTRICAL" ? "Electrical" : "Hydrosanitary";
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide" style={{ color: detail.networkType === "ELECTRICAL" ? "#f97316" : "#2563eb" }}>
          {networkLabel} Network — {SEGMENT_TYPE_LABEL[detail.segmentType]}
        </p>
        <h2 className="text-lg font-semibold text-slate-900">{detail.name}</h2>
        <p className="text-xs text-slate-400">
          {detail.code} · {detail.towerName}
          {detail.floorName ? ` / ${detail.floorName}` : ""}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Progress" value={`${detail.progressPct.toFixed(1)}%`} />
        <div>
          <div className="text-xs font-medium text-slate-400">Status</div>
          <div className="mt-1"><StatusBadge status={detail.status} /></div>
        </div>
      </div>
      <div className="space-y-2 border-t border-slate-100 pt-4 text-xs">
        <Row label="Installation progress" value={`${detail.name}: ${detail.progressPct.toFixed(0)}%`} />
        <Row label="Pressure / continuity test" value={detail.testStatus} />
      </div>
      <p className="rounded-md px-3 py-2 text-xs" style={{ background: detail.networkType === "ELECTRICAL" ? "#fff7ed" : "#eff6ff", color: detail.networkType === "ELECTRICAL" ? "#9a3412" : "#1e40af" }}>
        {detail.segmentType === "UNDERGROUND_MAIN"
          ? "Utility mains are treated as pre-existing infrastructure — always shown once this layer is enabled, at any month."
          : "This run's progress mirrors the same MEP schedule driving unit completion on this floor — they're computed from the same activity, never independently."}
      </p>
    </div>
  );
}

function Stat({ label, value, warn, small }: { label: string; value: string; warn?: boolean; small?: boolean }) {
  return (
    <div>
      <div className="text-xs font-medium text-slate-400">{label}</div>
      <div className={`mt-0.5 font-semibold ${warn ? "text-amber-600" : "text-slate-800"} ${small ? "text-sm" : "text-base"}`}>{value}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-400">{label}</span>
      <span className="font-medium text-slate-700">{value}</span>
    </div>
  );
}
