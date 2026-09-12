"use client";

export function CinematicToolsPanel({
  explodeFactor,
  onExplodeChange,
  isPlaying,
  progress,
  recordingLabel,
  onStartRecording,
  onCancelRecording,
  className = "",
}: {
  explodeFactor: number;
  onExplodeChange: (v: number) => void;
  isPlaying: boolean;
  progress: number;
  recordingLabel: string;
  onStartRecording: () => void;
  onCancelRecording: () => void;
  className?: string;
}) {
  return (
    <div className={`pointer-events-auto space-y-2 rounded-lg bg-white/95 p-3 text-xs shadow-sm ${className}`}>
      <div className="font-semibold uppercase tracking-wide text-slate-400">Despiece de Estructura</div>
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={explodeFactor}
        disabled={isPlaying}
        onChange={(e) => onExplodeChange(parseFloat(e.target.value))}
        className="w-full accent-indigo-600 disabled:opacity-40"
      />
      <div className="text-[10px] text-slate-400">{Math.round(explodeFactor * 100)}% explosión</div>

      <div className="mt-1 border-t border-slate-100 pt-2">
        <div className="mb-1.5 font-semibold uppercase tracking-wide text-slate-400">Video Promocional</div>
        {!isPlaying ? (
          <button
            onClick={onStartRecording}
            className="w-full rounded-md bg-indigo-600 px-2 py-1.5 text-left font-medium text-white transition-colors hover:bg-indigo-700"
          >
            Generar Video Promocional ({recordingLabel})
          </button>
        ) : (
          <div className="space-y-1.5">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
              <div className="h-full bg-indigo-600 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <button onClick={onCancelRecording} className="w-full rounded-md bg-red-600 px-2 py-1.5 text-left font-medium text-white transition-colors hover:bg-red-700">
              Cancelar Grabación
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
