"use client";

import { useRef, useState } from "react";
import { UnitInteriorScene } from "./UnitInteriorScene";
import { useTwinSelect } from "./use-twin-select";
import type { RoomView } from "@/lib/twin/rooms";
import { WALL_COLORS, FLOOR_TYPES, CABINETRY_FINISHES, type FinishSelection } from "@/lib/twin/finish-selection";
import { WALL_COLOR_HEX, FLOOR_COLOR_HEX, CABINETRY_COLOR_HEX } from "@/lib/twin/finish-colors";
import { saveFinishSelectionAction } from "@/app/projects/[projectId]/twin/actions";
import { useExplodedView } from "./useExplodedView";
import { useSceneRecorder, useRecordingFormatLabel } from "./useSceneRecorder";
import { ControlSidebar, SidebarSection } from "./ControlSidebar";
import { LIGHTING_MOODS, TYPOLOGIES, type LightingMood, type TypologyId, type SceneAction } from "./scene-presets";
import { AI3DBridge } from "./AI3DBridge";

export function UnitInteriorView({
  projectId,
  month,
  unitId,
  unitName,
  rooms,
  initialFinish,
  selectedRoomId,
  showroomActive,
  onToggleShowroom,
}: {
  projectId: string;
  month: number;
  unitId: string;
  unitName: string;
  rooms: RoomView[];
  initialFinish: FinishSelection;
  selectedRoomId?: string;
  showroomActive: boolean;
  onToggleShowroom: () => void;
}) {
  const select = useTwinSelect();
  const [finish, setFinish] = useState<FinishSelection>(initialFinish);
  const [saving, setSaving] = useState(false);
  const [lightingMood, setLightingMood] = useState<LightingMood>(LIGHTING_MOODS[0]);
  // Which Blender-built typology the real gemelo-digital model shows. Cosmetic
  // preview only — same caveat as the exterior scene's typology nav: units in
  // this demo's database don't yet carry a real distinct floor plan per size.
  const [typology, setTypology] = useState<TypologyId>("B");
  // "Modo Plano" — vista de planta arquitectonica (camara ortografica cenital,
  // sin rotacion) sobre el mismo modelo real, para comparar layouts rapido.
  const [modoPlano, setModoPlano] = useState(false);

  const { factorRef: explodeFactorRef, factor: explodeFactor, setFactor: setExplodeFactor } = useExplodedView(0);
  const [cinematic, setCinematic] = useState<{ playing: boolean; progress: number }>({ playing: false, progress: 0 });
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const lastProgressRef = useRef(0);
  const recorder = useSceneRecorder();
  const recordingLabel = useRecordingFormatLabel();

  function updateFinish(patch: Partial<FinishSelection>) {
    const next = { ...finish, ...patch };
    setFinish(next); // instant material update — Three.js re-renders immediately from this state
    setSaving(true);
    saveFinishSelectionAction(unitId, next).finally(() => setSaving(false));
  }

  function handleStartRecording() {
    const canvas = canvasElRef.current;
    if (!canvas) return;
    lastProgressRef.current = 0;
    recorder.start(canvas, `${unitName.replace(/\s+/g, "-").toLowerCase()}-tour-promocional`);
    setCinematic({ playing: true, progress: 0 });
  }

  function handleCancelRecording() {
    recorder.cancel();
    explodeFactorRef.current = 0;
    setExplodeFactor(0);
    setCinematic({ playing: false, progress: 0 });
  }

  function handleCinematicFinished() {
    recorder.finish();
    setExplodeFactor(explodeFactorRef.current);
    setCinematic({ playing: false, progress: 0 });
  }

  function handleCinematicProgress(t: number) {
    // The final shot partially peels the walls open (not a full explosion) for a
    // dramatic close on the room layout without losing the furniture context.
    const explodeStart = 0.82;
    explodeFactorRef.current = t < explodeStart ? 0 : Math.min(0.4, ((t - explodeStart) / (1 - explodeStart)) * 0.4);
    if (Math.abs(t - lastProgressRef.current) < 0.02 && t < 1) return;
    lastProgressRef.current = t;
    setCinematic((c) => (c.playing ? { ...c, progress: t } : c));
  }

  /** Applies AI Copilot Bridge actions to this unit's own local state. "view" actions are filtered out upstream (AI3DBridge, mode="interior") since this canvas can't fly to the site's facade/pool. */
  function handleAIActions(actions: SceneAction[]) {
    for (const action of actions) {
      switch (action.kind) {
        case "floor":
          updateFinish({ floorType: action.value });
          break;
        case "wall":
          updateFinish({ wallColor: action.value });
          break;
        case "cabinetry":
          updateFinish({ cabinetryFinish: action.value });
          break;
        case "lighting":
          setLightingMood(action.value);
          break;
        case "showroom":
          if (action.enabled !== showroomActive) onToggleShowroom();
          break;
        case "select-room": {
          const room = rooms.find((r) => r.type === action.room);
          if (room) select({ room: room.id });
          break;
        }
      }
    }
  }

  return (
    <>
      <UnitInteriorScene
        finish={finish}
        typology={typology}
        rooms={rooms}
        selectedRoomId={selectedRoomId}
        modoPlano={modoPlano}
        showroom={showroomActive}
        lightingMood={lightingMood}
        explodeFactorRef={explodeFactorRef}
        cinematicPlaying={cinematic.playing}
        onCinematicProgress={handleCinematicProgress}
        onCinematicFinished={handleCinematicFinished}
        canvasRef={canvasElRef}
      />

      <button
        onClick={() => select({ element: undefined, room: undefined, floor: undefined })}
        className="pointer-events-auto absolute left-4 top-4 rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-md hover:bg-slate-50"
      >
        ← Vista Exterior / Volver
      </button>

      <div className="pointer-events-none absolute left-4 bottom-4 rounded-lg bg-white/90 px-3 py-2 text-xs text-slate-500 shadow-sm">
        {unitName} — Interior View · Drag to rotate · Scroll to zoom · Click a room</div>

      <ControlSidebar
        comercial={
          <>
            <SidebarSection title="AI Copilot Bridge">
              <AI3DBridge projectId={projectId} month={month} onActions={handleAIActions} mode="interior" selectionLabel={unitName} />
            </SidebarSection>
            <SidebarSection title="Modelo Real — Tipología">
              <div className="space-y-1.5">
                {TYPOLOGIES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setTypology(t.id)}
                    className={`w-full rounded-md px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                      typology === t.id ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[10px] leading-tight text-slate-400">
                Modelo real (Blender/glTF) — reemplaza la vista procedural genérica.
              </p>
            </SidebarSection>

            <SidebarSection title="Vista">
              <button
                onClick={() => setModoPlano((v) => !v)}
                className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                  modoPlano ? "bg-slate-800 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {modoPlano ? "Modo Plano: ON (planta arquitectónica)" : "Modo Plano: OFF (vista 3D)"}
              </button>
              <p className="mt-1.5 text-[10px] leading-tight text-slate-400">
                Cámara ortográfica cenital fija sobre el mismo modelo real — solo pan/zoom, sin rotar.
              </p>
            </SidebarSection>

            <SidebarSection title="Personalización de Acabados en Vivo">
              <div className="flex items-center justify-between">
                {saving && <span className="text-[10px] text-amber-500">Guardando…</span>}
              </div>
              <SwatchGroup
                label="Piso"
                options={FLOOR_TYPES}
                selected={finish.floorType}
                colorMap={FLOOR_COLOR_HEX}
                onSelect={(v) => updateFinish({ floorType: v })}
              />
              <SwatchGroup
                label="Muros"
                options={WALL_COLORS}
                selected={finish.wallColor}
                colorMap={WALL_COLOR_HEX}
                onSelect={(v) => updateFinish({ wallColor: v })}
              />
              <SwatchGroup
                label="Mesón / Gabinetes"
                options={CABINETRY_FINISHES}
                selected={finish.cabinetryFinish}
                colorMap={CABINETRY_COLOR_HEX}
                onSelect={(v) => updateFinish({ cabinetryFinish: v })}
              />
              <p className="mt-1 text-[10px] text-slate-400">Cosmético — nunca afecta costos ni cronograma.</p>
            </SidebarSection>

            <SidebarSection title="Configuración de Iluminación">
              <div className="flex gap-1.5">
                {LIGHTING_MOODS.map((m) => (
                  <button
                    key={m}
                    onClick={() => setLightingMood(m)}
                    className={`flex-1 rounded-md px-1.5 py-1.5 text-[11px] font-medium transition-colors ${
                      lightingMood === m ? "bg-amber-500 text-slate-900" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </SidebarSection>

            <SidebarSection title="Ambientación Comercial">
              <button
                onClick={onToggleShowroom}
                className={`w-full rounded-md px-2 py-1.5 text-left text-xs font-medium transition-colors ${
                  showroomActive ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {showroomActive ? "Modo Showroom: ON" : "Modo Showroom: OFF"}
              </button>
            </SidebarSection>

            <SidebarSection title="Video Promocional">
              {!cinematic.playing ? (
                <button
                  onClick={handleStartRecording}
                  className="w-full rounded-md bg-indigo-600 px-2 py-1.5 text-left text-xs font-medium text-white transition-colors hover:bg-indigo-700"
                >
                  Generar Video Promocional ({recordingLabel})
                </button>
              ) : (
                <div className="space-y-1.5">
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${Math.round(cinematic.progress * 100)}%` }} />
                  </div>
                  <button
                    onClick={handleCancelRecording}
                    className="w-full rounded-md bg-red-600 px-2 py-1.5 text-left text-xs font-medium text-white transition-colors hover:bg-red-700"
                  >
                    Cancelar Grabación
                  </button>
                </div>
              )}
            </SidebarSection>
          </>
        }
        ingenieria={
          <>
            <SidebarSection title="Despiece de Estructura">
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodeFactor}
                disabled={cinematic.playing}
                onChange={(e) => setExplodeFactor(parseFloat(e.target.value))}
                className="w-full accent-indigo-600 disabled:opacity-40"
              />
              <div className="text-[10px] text-slate-400">{Math.round(explodeFactor * 100)}% explosión</div>
            </SidebarSection>
            <p className="text-[10px] leading-tight text-slate-400">
              Las capas MEP (eléctrica, hidrosanitaria, estructural) y el cronograma 4D se controlan desde la vista exterior general.
            </p>
          </>
        }
      />
    </>
  );
}

function SwatchGroup<T extends string>({
  label,
  options,
  selected,
  colorMap,
  onSelect,
}: {
  label: string;
  options: readonly T[];
  selected: T;
  colorMap: Record<T, string>;
  onSelect: (v: T) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 font-medium text-slate-500">{label}</div>
      <div className="flex gap-2">
        {options.map((opt) => (
          <button
            key={opt}
            onClick={() => onSelect(opt)}
            title={opt}
            className={`h-7 w-7 rounded-full border-2 transition-transform ${selected === opt ? "scale-110 border-amber-500" : "border-slate-200"}`}
            style={{ background: colorMap[opt] }}
          />
        ))}
      </div>
      <div className="mt-1 text-[10px] text-slate-400">{selected}</div>
    </div>
  );
}
