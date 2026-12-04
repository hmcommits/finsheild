"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  askCopilot,
  fetchDashboardData,
  fetchHealth,
  scoreCsvFile,
} from "@/lib/api";
import { buildStressBatchCsv, fmtPct } from "@/lib/format";
import type {
  DashboardData,
  HealthResponse,
  ScoredBatchEntry,
} from "@/lib/types";

export interface CopilotChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  provider?: string;
  model?: string;
  groundedTransactionId?: string | null;
}

interface SocContextValue {
  data: DashboardData | null;
  dataLoading: boolean;
  dataError: string | null;
  health: HealthResponse | null;
  backendOnline: boolean;
  healthChecked: boolean;
  refreshHealth: () => Promise<void>;
  copilotOpen: boolean;
  setCopilotOpen: (open: boolean) => void;
  copilotLoading: boolean;
  copilotMessages: CopilotChatEntry[];
  copilotSelectedTxId: string | null;
  setCopilotSelectedTxId: (txId: string | null) => void;
  openCopilot: (opts?: { prompt?: string; txId?: string | null }) => void;
  sendCopilotMessage: (message: string, overrideTxId?: string | null) => Promise<void>;
  clearCopilotChat: () => void;
  tourOpen: boolean;
  setTourOpen: (open: boolean) => void;
  testCsvOpen: boolean;
  setTestCsvOpen: (open: boolean) => void;
  batchEntries: ScoredBatchEntry[];
  activeBatchId: string | null;
  setActiveBatchId: (id: string | null) => void;
  batchError: string | null;
  setBatchError: (error: string | null) => void;
  isBatchScoring: boolean;
  processBatchFiles: (files: File[]) => void;
  removeBatchEntry: (id: string) => void;
  runSampleBatch: (navigateToVerify?: boolean) => void;
}

const SocContext = createContext<SocContextValue | null>(null);

function screenLabelFromPath(pathname: string): string {
  switch (pathname) {
    case "/":
      return "Command Center";
    case "/queue":
      return "Fraud Triage & Audit Queue";
    case "/sandbox":
      return "Live Fraud Sandbox";
    case "/defense":
      return "Threshold Lab & Model Defense";
    case "/verify":
      return "Batch Scorer & Submission Verifier";
    default:
      return pathname;
  }
}

export function SocProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [healthChecked, setHealthChecked] = useState(false);

  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState<CopilotChatEntry[]>([]);
  const [copilotSelectedTxId, setCopilotSelectedTxId] = useState<string | null>(null);

  const [tourOpen, setTourOpen] = useState(false);
  const [testCsvOpen, setTestCsvOpen] = useState(false);

  const [batchEntries, setBatchEntries] = useState<ScoredBatchEntry[]>([]);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);

  const isBatchScoring = batchEntries.some((item) => item.status === "uploading");

  useEffect(() => {
    if (!isBatchScoring) return;
    const timer = setInterval(() => {
      setBatchEntries((prev) =>
        prev.map((item) =>
          item.status === "uploading"
            ? { ...item, progress: Math.min(88, item.progress + 12) }
            : item
        )
      );
    }, 200);
    return () => clearInterval(timer);
  }, [isBatchScoring]);

  useEffect(() => {
    let active = true;
    fetchDashboardData()
      .then((payload) => {
        if (!active) return;
        setData(payload);
        setDataError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setDataError(
          err instanceof Error ? err.message : "Unable to load dashboard_data.json"
        );
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const res = await fetchHealth();
      setHealth(res);
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    } finally {
      setHealthChecked(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let quickTimer: ReturnType<typeof setTimeout> | null = null;
    const poll = () => {
      fetchHealth()
        .then((res) => {
          if (!active) return;
          setHealth(res);
          setBackendOnline(true);
          if (res.llm_discovery_pending && !quickTimer) {
            quickTimer = setTimeout(() => {
              quickTimer = null;
              if (active) poll();
            }, 8000);
          }
        })
        .catch(() => {
          if (!active) return;
          setBackendOnline(false);
        })
        .finally(() => {
          if (active) setHealthChecked(true);
        });
    };
    poll();
    const timer = setInterval(poll, 30000);
    return () => {
      active = false;
      clearInterval(timer);
      if (quickTimer) clearTimeout(quickTimer);
    };
  }, []);

  const sendCopilotMessage = useCallback(
    async (message: string, overrideTxId?: string | null) => {
      const trimmed = message.trim();
      if (!trimmed || copilotLoading) return;

      const effectiveTxId =
        overrideTxId !== undefined ? overrideTxId : copilotSelectedTxId;

      const userEntry: CopilotChatEntry = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        content: trimmed,
      };

      const historySnapshot = copilotMessages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setCopilotMessages((prev) => [...prev, userEntry]);
      setCopilotLoading(true);

      try {
        const res = await askCopilot({
          message: trimmed,
          history: historySnapshot,
          context: {
            active_screen: screenLabelFromPath(pathname),
            selected_transaction_id: effectiveTxId || undefined,
          },
        });
        setBackendOnline(true);
        setHealth((prev) =>
          prev
            ? { ...prev, llm_provider: res.provider, llm_model: res.model }
            : prev
        );
        const assistantEntry: CopilotChatEntry = {
          id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          role: "assistant",
          content: res.reply,
          provider: res.provider,
          model: res.model,
          groundedTransactionId: res.grounded_transaction_id,
        };
        setCopilotMessages((prev) => [...prev, assistantEntry]);
      } catch (err: unknown) {
        setBackendOnline(false);
        const msg =
          err instanceof Error ? err.message : "Backend API unreachable.";
        setCopilotMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: `**Copilot Offline:** Could not reach FastAPI (${msg}). Start \`uvicorn backend.server:app --port 8000\` to enable live Q&A.`,
            provider: "offline",
          },
        ]);
      } finally {
        setCopilotLoading(false);
      }
    },
    [copilotLoading, copilotMessages, copilotSelectedTxId, pathname]
  );

  const openCopilot = useCallback(
    (opts?: { prompt?: string; txId?: string | null }) => {
      if (opts?.txId !== undefined) {
        setCopilotSelectedTxId(opts.txId);
      }
      setCopilotOpen(true);
      if (opts?.prompt) {
        void sendCopilotMessage(
          opts.prompt,
          opts.txId !== undefined ? opts.txId : copilotSelectedTxId
        );
      }
    },
    [copilotSelectedTxId, sendCopilotMessage]
  );

  const clearCopilotChat = useCallback(() => {
    setCopilotMessages([]);
  }, []);

  const scoreSingleFile = useCallback(async (file: File) => {
    const id = `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newItem: ScoredBatchEntry = {
      id,
      file,
      progress: 18,
      status: "uploading",
    };

    setBatchError(null);
    setBatchEntries((prev) => [newItem, ...prev]);
    setActiveBatchId(id);

    try {
      const res = await scoreCsvFile(file);
      setBackendOnline(true);
      const summaryText = `${res.summary.rows_scored.toLocaleString()} rows • ${res.summary.flagged_count.toLocaleString()} flagged (${fmtPct(res.summary.flagged_rate)})`;
      setBatchEntries((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                progress: 100,
                status: "completed",
                summaryText,
                result: res,
              }
            : item
        )
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to score uploaded CSV.";
      setBatchError(msg);
      setBatchEntries((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                progress: 100,
                status: "error",
                errorText: msg,
              }
            : item
        )
      );
    }
  }, []);

  const processBatchFiles = useCallback(
    (files: File[]) => {
      for (const file of files) {
        void scoreSingleFile(file);
      }
    },
    [scoreSingleFile]
  );

  const removeBatchEntry = useCallback(
    (id: string) => {
      const remaining = batchEntries.filter((item) => item.id !== id);
      setBatchEntries(remaining);
      if (activeBatchId === id) {
        const nextCompleted = remaining.find((item) => item.status === "completed");
        setActiveBatchId(nextCompleted?.id ?? null);
      }
    },
    [activeBatchId, batchEntries]
  );

  const runSampleBatch = useCallback(
    (navigateToVerify = false) => {
      if (!data) return;
      if (navigateToVerify && pathname !== "/verify") {
        router.push("/verify");
      }
      if (isBatchScoring) return;
      const csvStr = buildStressBatchCsv(data.test_transactions);
      const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
      const file = new File([blob], "stress_batch_25.csv", { type: "text/csv" });
      void scoreSingleFile(file);
    },
    [data, isBatchScoring, pathname, router, scoreSingleFile]
  );

  const value = useMemo<SocContextValue>(
    () => ({
      data,
      dataLoading,
      dataError,
      health,
      backendOnline,
      healthChecked,
      refreshHealth,
      copilotOpen,
      setCopilotOpen,
      copilotLoading,
      copilotMessages,
      copilotSelectedTxId,
      setCopilotSelectedTxId,
      openCopilot,
      sendCopilotMessage,
      clearCopilotChat,
      tourOpen,
      setTourOpen,
      testCsvOpen,
      setTestCsvOpen,
      batchEntries,
      activeBatchId,
      setActiveBatchId,
      batchError,
      setBatchError,
      isBatchScoring,
      processBatchFiles,
      removeBatchEntry,
      runSampleBatch,
    }),
    [
      data,
      dataLoading,
      dataError,
      health,
      backendOnline,
      healthChecked,
      refreshHealth,
      copilotOpen,
      copilotLoading,
      copilotMessages,
      copilotSelectedTxId,
      openCopilot,
      sendCopilotMessage,
      clearCopilotChat,
      tourOpen,
      testCsvOpen,
      batchEntries,
      activeBatchId,
      batchError,
      isBatchScoring,
      processBatchFiles,
      removeBatchEntry,
      runSampleBatch,
    ]
  );

  return <SocContext.Provider value={value}>{children}</SocContext.Provider>;
}

export function useSoc(): SocContextValue {
  const ctx = useContext(SocContext);
  if (!ctx) {
    throw new Error("useSoc must be used within a SocProvider");
  }
  return ctx;
}
