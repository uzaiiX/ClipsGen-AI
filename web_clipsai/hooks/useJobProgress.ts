"use client";

import { useEffect, useRef, useState } from "react";
import { useNotificationsOptional } from "@/context/NotificationsContext";

const WS_URL =
  (typeof process !== "undefined" && process.env.NEXT_PUBLIC_WS_URL) ||
  "ws://localhost:8000";

export interface JobProgress {
  status: string;      // "processing" | "completed" | "failed" | …
  step: string;        // "transcribing" | "detecting_clips" | …
  progress: number;    // 0 – 100
  message: string;     // human-readable description
}

const TERMINAL_STATUSES = new Set(["completed", "failed", "not_found"]);

export type UseJobProgressOptions = {
  /** Used for in-app notifications when the job finishes. */
  filename?: string | null;
};

/**
 * Opens a WebSocket to ws://…/ws/{jobId} and streams live progress.
 * Returns the latest progress snapshot and a boolean indicating if
 * the connection is still open.
 *
 * Automatically closes and cleans up when the job reaches a terminal state
 * or the component unmounts.
 */
export function useJobProgress(
  jobId: string | null,
  options?: UseJobProgressOptions
): {
  progress: JobProgress | null;
  connected: boolean;
} {
  const [progress, setProgress] = useState<JobProgress | null>(null);
  const [connected, setConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  /** Avoid duplicate navbar notifications if the hook fires twice or WS replays terminal. */
  const terminalNotifiedRef = useRef<string | null>(null);
  const pushJobRef = useRef<
    | ((p: {
        jobId: string;
        filename?: string | null;
        kind: "completed" | "failed";
      }) => void)
    | null
  >(null);
  pushJobRef.current = useNotificationsOptional()?.pushJobNotification ?? null;

  const filename = options?.filename ?? null;

  useEffect(() => {
    terminalNotifiedRef.current = null;
  }, [jobId]);

  useEffect(() => {
    if (!jobId) return;
    const id = jobId;

    function connect() {
      const ws = new WebSocket(`${WS_URL}/ws/${id}`);
      wsRef.current = ws;

      ws.onopen = () => setConnected(true);

      ws.onmessage = (event) => {
        try {
          const data: JobProgress = JSON.parse(event.data);
          setProgress(data);
          const st = data.status;
          const isOutcome = st === "completed" || st === "failed";
          if (
            isOutcome &&
            terminalNotifiedRef.current !== id &&
            pushJobRef.current
          ) {
            terminalNotifiedRef.current = id;
            pushJobRef.current({
              jobId: id,
              filename,
              kind: st === "completed" ? "completed" : "failed",
            });
          }
          if (TERMINAL_STATUSES.has(st)) {
            ws.close();
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [jobId, filename]);

  return { progress, connected };
}
