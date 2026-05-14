"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useAuth } from "@/context/AuthContext";

const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export type JobNotificationKind = "completed" | "failed";

export interface JobNotification {
  jobId: string;
  filename: string | null;
  kind: JobNotificationKind;
  /** When the outcome was detected (typically completion time) */
  createdAt: string;
}

function notifyIsFresh(item: Pick<JobNotification, "createdAt">): boolean {
  const t = new Date(item.createdAt).getTime();
  return Number.isFinite(t) && Date.now() - t >= 0 && Date.now() - t < ONE_WEEK_MS;
}

function storageKeyForUser(userId: string | null): string | null {
  if (!userId) return null;
  return `clipsai_notifications_unread_v1_${userId}`;
}

function loadUnread(key: string): JobNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is JobNotification =>
        x != null &&
        typeof x === "object" &&
        typeof (x as JobNotification).jobId === "string" &&
        ((x as JobNotification).kind === "completed" ||
          (x as JobNotification).kind === "failed")
    );
  } catch {
    return [];
  }
}

function saveUnread(key: string, items: JobNotification[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    /* ignore quota */
  }
}

interface NotificationsContextValue {
  unreadCount: number;
  unreadItems: JobNotification[];
  pushJobNotification: (payload: {
    jobId: string;
    filename?: string | null;
    kind: JobNotificationKind;
  }) => void;
  /**
   * When the bell panel opens: returns a snapshot for the dropdown and clears unread
   * (badge + “New” on project rows).
   */
  acknowledgeUnreadForPanel: () => JobNotification[];
  /** True when job should display the teal “New” chip (still unread & within 7 days). */
  shouldShowJobNewBadge: (job: {
    job_id: string;
    status: string;
    completed_at?: string;
    created_at?: string;
  }) => boolean;
}

const NotificationsContext = createContext<NotificationsContextValue | null>(
  null
);

export function NotificationsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user } = useAuth();
  const storageKey = useMemo(() => storageKeyForUser(user?.id ?? null), [user?.id]);

  const [unreadItems, setUnreadItems] = useState<JobNotification[]>([]);

  /** On user switch: load persisted unread for signed-in users only */
  useEffect(() => {
    if (!storageKey) {
      setUnreadItems([]);
      return;
    }
    const loaded = loadUnread(storageKey);
    const fresh = loaded.filter((i) => notifyIsFresh(i));
    setUnreadItems(fresh);
    if (fresh.length !== loaded.length) {
      saveUnread(storageKey, fresh);
    }
  }, [storageKey]);

  /** When logged out, keep memory empty only (bucket is keyed by user id) */
  useEffect(() => {
    if (!user) setUnreadItems([]);
  }, [user]);

  const pushJobNotification = useCallback(
    (payload: {
      jobId: string;
      filename?: string | null;
      kind: JobNotificationKind;
    }) => {
      if (!payload.jobId || !storageKey) return;

      const now = new Date().toISOString();
      setUnreadItems((prev) => {
        const merged = [...prev.filter((x) => x.jobId !== payload.jobId)];
        merged.push({
          jobId: payload.jobId,
          filename: payload.filename ?? null,
          kind: payload.kind,
          createdAt: now,
        });
        const fresh = merged.filter((i) => notifyIsFresh(i));
        saveUnread(storageKey, fresh);
        return fresh;
      });
    },
    [storageKey]
  );

  const acknowledgeUnreadForPanel = useCallback((): JobNotification[] => {
    if (!storageKey) return [];
    let snapshot: JobNotification[] = [];
    setUnreadItems((curr) => {
      snapshot = [...curr];
      saveUnread(storageKey, []);
      return [];
    });
    return [...snapshot].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [storageKey]);

  const shouldShowJobNewBadge = useCallback(
    (job: {
      job_id: string;
      status: string;
      completed_at?: string;
      created_at?: string;
    }) => {
      if (job.status !== "completed" && job.status !== "failed") return false;
      const match = unreadItems.find((n) => n.jobId === job.job_id);
      if (!match || !notifyIsFresh(match)) return false;
      const anchor = job.completed_at || job.created_at;
      if (!anchor) return true;
      return Date.now() - new Date(anchor).getTime() < ONE_WEEK_MS;
    },
    [unreadItems]
  );

  const value = useMemo<NotificationsContextValue>(
    () => ({
      unreadCount: unreadItems.length,
      unreadItems,
      pushJobNotification,
      acknowledgeUnreadForPanel,
      shouldShowJobNewBadge,
    }),
    [
      unreadItems,
      pushJobNotification,
      acknowledgeUnreadForPanel,
      shouldShowJobNewBadge,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return ctx;
}

/** For optional use outside strict provider (should not happen in app shell). */
export function useNotificationsOptional(): NotificationsContextValue | null {
  return useContext(NotificationsContext);
}
