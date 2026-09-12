"use client";

import { useCallback, useRef, useState, useSyncExternalStore } from "react";

/** Preferred mime types in order — MP4 first where the browser genuinely supports MediaRecorder output for it (mainly recent Chrome), WebM everywhere else. */
const MIME_CANDIDATES = ["video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

export function pickRecordingMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "video/webm";
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "video/webm";
}

const noopSubscribe = () => () => {};

/**
 * Which format the browser will actually record ("MP4" or "WebM"), for display on the
 * record button. `MediaRecorder` doesn't exist during SSR, so this uses
 * useSyncExternalStore's server-snapshot escape hatch — React renders the "WebM"
 * server snapshot for the initial client pass (matching the SSR-ed HTML exactly, no
 * hydration mismatch) and swaps in the real, feature-detected client snapshot right
 * after. The capability never changes mid-session, so subscribing is a no-op.
 */
export function useRecordingFormatLabel(): "MP4" | "WebM" {
  return useSyncExternalStore(
    noopSubscribe,
    () => (pickRecordingMimeType().includes("mp4") ? "MP4" : "WebM"),
    () => "WebM"
  );
}

/**
 * Captures a <canvas> element's WebGL output via canvas.captureStream() +
 * MediaRecorder, and triggers a browser download of the resulting video Blob
 * on completion. `cancel()` discards the recording instead — used when the
 * user backs out of a cinematic recording mid-flight.
 */
export function useSceneRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);

  const start = useCallback((canvas: HTMLCanvasElement, filenameBase: string) => {
    const stream = canvas.captureStream(60);
    const mimeType = pickRecordingMimeType();
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 8_000_000 });
    chunksRef.current = [];
    discardRef.current = false;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      setIsRecording(false);
      if (discardRef.current || chunksRef.current.length === 0) return;
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const ext = mimeType.includes("mp4") ? "mp4" : "webm";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${filenameBase}.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };

    recorderRef.current = recorder;
    recorder.start();
    setIsRecording(true);
  }, []);

  /** Natural completion — stop capturing and download the finished video. */
  const finish = useCallback(() => {
    recorderRef.current?.stop();
  }, []);

  /** User backed out mid-recording — stop capturing but discard the result. */
  const cancel = useCallback(() => {
    discardRef.current = true;
    recorderRef.current?.stop();
  }, []);

  return { isRecording, start, finish, cancel };
}
