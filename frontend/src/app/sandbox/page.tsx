"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Moon,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  WifiOff,
  Zap,
} from "lucide-react";
import { useSoc } from "@/components/SocContext";
import { RiskGauge } from "@/components/RiskGauge";
import { XaiWaterfallChart } from "@/components/XaiWaterfallChart";
import { predictTransaction } from "@/lib/api";
import {
  DEVICE_TYPES,
  SANDBOX_PRESETS,
  TRANSACTION_TYPES,
  fmtPct,
  transactionToPredictRequest,
} from "@/lib/format";
import type { DashboardData, PredictRequest, PredictResponse } from "@/lib/types";

interface SandboxWorkspaceProps {
  data: DashboardData | null;
  backendOnline: boolean;
  initialForm: PredictRequest;
  initialLabel: string;
  initialTxId: string | null;
}

function SandboxWorkspace({
  data,
  backendOnline,
  initialForm,
  initialLabel,
  initialTxId,
}: SandboxWorkspaceProps) {
  const [form, setForm] = useState<PredictRequest>(initialForm);
  const [activePresetLabel, setActivePresetLabel] = useState<string>(initialLabel);
  const [loadedFromTx, setLoadedFromTx] = useState<string | null>(initialTxId);

  const [prediction, setPrediction] = useState<PredictResponse | null>(null);
  const [predicting, setPredicting] = useState(false);
  const [predictError, setPredictError] = useState<string | null>(null);
  const [lastAppliedFlip, setLastAppliedFlip] = useState<string | null>(null);

  const delayRef = useRef<number>(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const delay = delayRef.current;
    delayRef.current = 120;

    const timer = setTimeout(() => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setPredicting(true);

      predictTransaction(form, ctrl.signal)
        .then((res) => {
          if (ctrl.signal.aborted) return;
          setPrediction(res);
          setPredictError(null);
        })
        .catch((err: unknown) => {
          if (ctrl.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setPredictError(
            err instanceof Error
              ? err.message
              : "FastAPI /api/predict unreachable."
          );
        })
        .finally(() => {
          if (!ctrl.signal.aborted) {
            setPredicting(false);
          }
        });
    }, delay);

    return () => {
      clearTimeout(timer);
    };
  }, [form]);

  const updateField = useCallback(
    <K extends keyof PredictRequest>(key: K, value: PredictRequest[K]) => {
      delayRef.current = 120;
      setLastAppliedFlip(null);
      setForm((prev) => ({ ...prev, [key]: value }));
    },
    []
  );

  const applyPreset = (presetId: string) => {
    const preset = SANDBOX_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    delayRef.current = 0;
    setLoadedFromTx(null);
    setLastAppliedFlip(null);

    if (presetId === "top_risk_zd00811" && data) {
      const zd = data.test_transactions.find(
        (t) => t.transaction_id === "ZD00811"
      );
      if (zd) {
        setForm(transactionToPredictRequest(zd));
        setActivePresetLabel(preset.label);
        return;
      }
    }
    setForm(preset.payload);
    setActivePresetLabel(preset.label);
  };

  const applyCounterfactualPatch = (
    title: string,
    patch: Partial<PredictRequest>
  ) => {
    delayRef.current = 0;
    setLastAppliedFlip(title);
    setForm((prev) => ({ ...prev, ...patch }));
  };

  const avgAmt = form.average_transaction_amount;
  const spendRatio =
    avgAmt !== null && avgAmt > 0 ? form.amount / avgAmt : null;
  const isNightWindow =
    form.transaction_hour <= 4 || form.transaction_hour >= 23;

  const isFraud = prediction ? prediction.fraud === 1 : false;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#000000] sm:text-2xl">
            <FlaskConical className="h-5 w-5 shrink-0 text-[#E85002]" />
            Live Fraud Sandbox &amp; Counterfactual Flip Engine
          </h1>
          <p className="mt-1 text-xs text-[#646464] sm:text-sm">
            Adjust any of the 13 raw features{" "}
            <span className="font-semibold text-[#E85002]">
              to simulate real-time ensemble scoring
            </span>{" "}
            and test minimal counterfactual flips.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {loadedFromTx && (
            <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#FFE3B3] bg-[#FFF3E8] px-3 py-1 text-xs font-bold text-[#E85002]">
              Pre-loaded: {loadedFromTx}
            </span>
          )}
          <span className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-[#D4D4D8] bg-white px-3 py-1 text-xs text-[#646464]">
            Profile: <strong className="truncate text-[#000000]">{activePresetLabel}</strong>
          </span>
        </div>
      </div>

      {/* Offline Banner */}
      {(predictError || !backendOnline) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#FFE3B3] bg-[#FFF7EB] px-4 py-3 text-xs text-[#EA6113]">
          <div className="flex min-w-0 items-start gap-2 sm:items-center">
            <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-[#E85002] sm:mt-0" />
            <span className="min-w-0 break-words">
              <strong>Live FastAPI Offline:</strong>{" "}
              {predictError ||
                "Start the backend (`python -m uvicorn backend.server:app --port 8000`) to score custom perturbations and compute counterfactual flips."}
            </span>
          </div>
        </div>
      )}

      {/* Main 2-Column Split */}
      <div className="grid grid-cols-1 gap-4 sm:gap-6 xl:grid-cols-12">
        {/* Left Panel: Presets & 13 Interactive Inputs */}
        <div className="min-w-0 space-y-4 sm:space-y-5 xl:col-span-6">
          {/* Presets */}
          <div className="soc-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold tracking-wider text-[#646464] uppercase">
                1. Quick Presets
              </span>
              <button
                type="button"
                onClick={() => applyPreset("borderline_edge")}
                className="inline-flex select-none items-center gap-1 text-[11px] font-semibold text-[#E85002] hover:text-[#C10801]"
              >
                <RotateCcw className="h-3 w-3" />
                Reset Borderline
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {SANDBOX_PRESETS.map((preset) => {
                const badgeClass =
                  preset.tone === "fraud"
                    ? "border-[#FBCFC2] hover:border-[#E85002] bg-[#FFF1EC]/50"
                    : preset.tone === "borderline"
                      ? "border-[#FFE3B3] hover:border-[#F88F22] bg-[#FFF7EB]/60"
                      : "border-[#BBF7D0] hover:border-[#10B981] bg-[#ECFDF5]/50";
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    className={`flex select-none flex-col justify-start rounded-xl border p-3 text-left transition hover:shadow-xs ${badgeClass}`}
                  >
                    <div className="text-xs font-bold text-[#000000]">
                      {preset.label}
                    </div>
                    <div className="mt-1 text-[11px] text-[#646464]">
                      {preset.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Computed Feature Badges */}
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`tabular-mono inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${
                spendRatio !== null && spendRatio > 3
                  ? "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                  : "border-[#D4D4D8] bg-white text-[#333333]"
              }`}
            >
              Spend Ratio:{" "}
              {spendRatio !== null ? `${spendRatio.toFixed(2)}× Avg` : "Null Avg"}
            </span>
            <span
              className={`tabular-mono inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-semibold ${
                isNightWindow
                  ? "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                  : "border-[#D4D4D8] bg-white text-[#333333]"
              }`}
            >
              <Moon className="h-3 w-3" />
              Midnight Window (23–04h): {isNightWindow ? "YES" : "NO"}
            </span>
          </div>

          {/* 13 Feature Controls */}
          <div className="soc-card space-y-5 p-4 sm:p-5">
            {/* Group A: Amount & Spend */}
            <div>
              <h2 className="mb-3 text-xs font-bold tracking-wider text-[#E85002] uppercase">
                Amount &amp; Spend Baseline
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-amount" className="font-medium text-[#333333]">
                      Amount ($)
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      ${form.amount.toFixed(2)}
                    </span>
                  </div>
                  <input
                    id="sb-amount"
                    type="range"
                    min={5}
                    max={5000}
                    step={5}
                    value={Math.min(5000, form.amount)}
                    onChange={(e) =>
                      updateField("amount", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002]"
                  />
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={form.amount}
                    onChange={(e) =>
                      updateField("amount", Math.max(0, Number(e.target.value) || 0))
                    }
                    className="tabular-mono mt-1.5 w-full rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-1.5 text-xs font-semibold text-[#111111] focus:border-[#E85002] focus:bg-white focus:outline-none"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sb-avg-amount" className="truncate font-medium text-[#333333]">
                      Avg Tx Spend ($)
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateField(
                          "average_transaction_amount",
                          form.average_transaction_amount === null ? 295.87 : null
                        )
                      }
                      className={`tabular-mono inline-flex shrink-0 select-none items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        form.average_transaction_amount === null
                          ? "bg-[#FFF7EB] text-[#EA6113] border border-[#FFE3B3]"
                          : "bg-[#F3F4F6] text-[#646464] hover:text-[#111111]"
                      }`}
                    >
                      {form.average_transaction_amount === null
                        ? "Missing (Null)"
                        : "Set Null"}
                    </button>
                  </div>
                  <input
                    id="sb-avg-amount"
                    type="range"
                    min={20}
                    max={2000}
                    step={5}
                    disabled={form.average_transaction_amount === null}
                    value={Math.min(
                      2000,
                      form.average_transaction_amount ?? 295.87
                    )}
                    onChange={(e) =>
                      updateField(
                        "average_transaction_amount",
                        Number(e.target.value)
                      )
                    }
                    className="w-full accent-[#E85002] disabled:opacity-40"
                  />
                  <input
                    type="number"
                    min={1}
                    step={1}
                    disabled={form.average_transaction_amount === null}
                    value={form.average_transaction_amount ?? ""}
                    placeholder="Null (MCAR)"
                    onChange={(e) =>
                      updateField(
                        "average_transaction_amount",
                        e.target.value === ""
                          ? null
                          : Math.max(1, Number(e.target.value))
                      )
                    }
                    className="tabular-mono mt-1.5 w-full rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-1.5 text-xs font-semibold text-[#111111] focus:border-[#E85002] focus:bg-white focus:outline-none disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            {/* Group B: Context & Channel */}
            <div className="border-t border-[#D4D4D8] pt-4">
              <h2 className="mb-3 text-xs font-bold tracking-wider text-[#E85002] uppercase">
                Timing, Channel &amp; Device
              </h2>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3 sm:gap-4">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-hour" className="font-medium text-[#333333]">
                      Hour (0–23)
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      {String(form.transaction_hour).padStart(2, "0")}:00
                    </span>
                  </div>
                  <input
                    id="sb-hour"
                    type="range"
                    min={0}
                    max={23}
                    step={1}
                    value={form.transaction_hour}
                    onChange={(e) =>
                      updateField("transaction_hour", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="sb-type"
                    className="mb-1 block text-xs font-medium text-[#333333]"
                  >
                    Transaction Type
                  </label>
                  <select
                    id="sb-type"
                    value={form.transaction_type}
                    onChange={(e) =>
                      updateField("transaction_type", e.target.value)
                    }
                    className="w-full rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-1.5 text-xs font-semibold text-[#111111] focus:border-[#E85002] focus:outline-none"
                  >
                    {TRANSACTION_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sb-device"
                    className="mb-1 block text-xs font-medium text-[#333333]"
                  >
                    Device Type (Nullable)
                  </label>
                  <select
                    id="sb-device"
                    value={form.device_type ?? ""}
                    onChange={(e) =>
                      updateField(
                        "device_type",
                        e.target.value === "" ? null : e.target.value
                      )
                    }
                    className="w-full rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-1.5 text-xs font-semibold text-[#111111] focus:border-[#E85002] focus:outline-none"
                  >
                    {DEVICE_TYPES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="">Missing (Null)</option>
                  </select>
                </div>
              </div>

              {/* Binary Toggles */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() =>
                    updateField("new_device", form.new_device === 1 ? 0 : 1)
                  }
                  className={`flex select-none items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    form.new_device === 1
                      ? "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                      : "border-[#D4D4D8] bg-[#F9F9F9] text-[#333333]"
                  }`}
                >
                  <span className="truncate">New Device Login</span>
                  <span className="tabular-mono shrink-0 whitespace-nowrap font-bold">
                    {form.new_device === 1 ? "YES (1)" : "NO (0)"}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    updateField(
                      "international_transaction",
                      form.international_transaction === 1 ? 0 : 1
                    )
                  }
                  className={`flex select-none items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    form.international_transaction === 1
                      ? "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                      : "border-[#D4D4D8] bg-[#F9F9F9] text-[#333333]"
                  }`}
                >
                  <span className="truncate">International Tx</span>
                  <span className="tabular-mono shrink-0 whitespace-nowrap font-bold">
                    {form.international_transaction === 1 ? "YES (1)" : "NO (0)"}
                  </span>
                </button>
              </div>
            </div>

            {/* Group C: Risk Scores & Velocity */}
            <div className="border-t border-[#D4D4D8] pt-4">
              <h2 className="mb-3 text-xs font-bold tracking-wider text-[#E85002] uppercase">
                Risk Telemetry &amp; Account History
              </h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sb-loc" className="truncate font-medium text-[#333333]">
                      Location Risk (0–100)
                    </label>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tabular-mono font-bold text-[#000000]">
                        {form.location_risk !== null
                          ? form.location_risk.toFixed(0)
                          : "Null"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            "location_risk",
                            form.location_risk === null ? 49 : null
                          )
                        }
                        className="inline-flex shrink-0 select-none items-center whitespace-nowrap rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold text-[#646464] hover:text-[#111111]"
                      >
                        {form.location_risk === null ? "Set" : "Null"}
                      </button>
                    </div>
                  </div>
                  <input
                    id="sb-loc"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={form.location_risk === null}
                    value={form.location_risk ?? 49}
                    onChange={(e) =>
                      updateField("location_risk", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002] disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                    <label htmlFor="sb-mer" className="truncate font-medium text-[#333333]">
                      Merchant Risk (0–100)
                    </label>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tabular-mono font-bold text-[#000000]">
                        {form.merchant_risk !== null
                          ? form.merchant_risk.toFixed(0)
                          : "Null"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            "merchant_risk",
                            form.merchant_risk === null ? 50 : null
                          )
                        }
                        className="inline-flex shrink-0 select-none items-center whitespace-nowrap rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-semibold text-[#646464] hover:text-[#111111]"
                      >
                        {form.merchant_risk === null ? "Set" : "Null"}
                      </button>
                    </div>
                  </div>
                  <input
                    id="sb-mer"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    disabled={form.merchant_risk === null}
                    value={form.merchant_risk ?? 50}
                    onChange={(e) =>
                      updateField("merchant_risk", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002] disabled:opacity-40"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-fa" className="font-medium text-[#333333]">
                      Failed Auth Attempts
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      {form.failed_attempts}
                    </span>
                  </div>
                  <input
                    id="sb-fa"
                    type="range"
                    min={0}
                    max={6}
                    step={1}
                    value={form.failed_attempts}
                    onChange={(e) =>
                      updateField("failed_attempts", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-vel" className="font-medium text-[#333333]">
                      1h Tx Velocity
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      {form.transactions_last_1h}
                    </span>
                  </div>
                  <input
                    id="sb-vel"
                    type="range"
                    min={0}
                    max={10}
                    step={1}
                    value={form.transactions_last_1h}
                    onChange={(e) =>
                      updateField("transactions_last_1h", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-age" className="font-medium text-[#333333]">
                      Account Age (Days)
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      {form.account_age_days.toLocaleString()}d
                    </span>
                  </div>
                  <input
                    id="sb-age"
                    type="range"
                    min={1}
                    max={3650}
                    step={10}
                    value={Math.min(3650, form.account_age_days)}
                    onChange={(e) =>
                      updateField("account_age_days", Number(e.target.value))
                    }
                    className="w-full accent-[#E85002]"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <label htmlFor="sb-prev" className="font-medium text-[#333333]">
                      Prior Transactions
                    </label>
                    <span className="tabular-mono font-bold text-[#000000]">
                      {form.previous_transactions.toLocaleString()}
                    </span>
                  </div>
                  <input
                    id="sb-prev"
                    type="range"
                    min={0}
                    max={800}
                    step={5}
                    value={Math.min(800, form.previous_transactions)}
                    onChange={(e) =>
                      updateField(
                        "previous_transactions",
                        Number(e.target.value)
                      )
                    }
                    className="w-full accent-[#E85002]"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Panel: Live Prediction, Waterfall & Counterfactual Engine */}
        <div className="min-w-0 space-y-4 sm:space-y-5 xl:col-span-6">
          {/* Verdict & Gauge */}
          <div className="soc-card p-4 sm:p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-wider text-[#646464] uppercase">
                  Live Hybrid Inference
                </span>
                {predicting && (
                  <span className="tabular-mono text-[10px] font-semibold text-[#E85002]">
                    Scoring...
                  </span>
                )}
              </div>

              {prediction &&
                (isFraud ? (
                  <span
                    data-testid="sandbox-verdict-badge"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-3.5 py-1 text-xs font-extrabold tracking-wide text-[#C10801]"
                  >
                    <ShieldAlert className="h-4 w-4" />
                    FLAGGED: FRAUD (1)
                  </span>
                ) : (
                  <span
                    data-testid="sandbox-verdict-badge"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-3.5 py-1 text-xs font-extrabold tracking-wide text-[#15803D]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    CLEARED: SAFE (0)
                  </span>
                ))}
            </div>

            {lastAppliedFlip && (
              <div className="mb-4 flex items-center gap-2 rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] px-3 py-2 text-xs text-[#333333]">
                <Zap className="h-3.5 w-3.5 shrink-0 text-[#E85002]" />
                <span>
                  Counterfactual Patch Applied:{" "}
                  <strong className="text-[#000000]">{lastAppliedFlip}</strong>
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="flex items-center justify-center">
                <RiskGauge
                  probability={prediction?.p_blend ?? 0}
                  threshold={prediction?.threshold ?? 0.172}
                  size="md"
                />
              </div>
              <div className="flex flex-col justify-center space-y-2.5">
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-[#333333]">
                      XGBoost ({Math.round((prediction?.weights.xgboost ?? data?.meta.blend_weights.xgboost ?? 0.4) * 100)}%)
                    </span>
                    <span className="tabular-mono font-bold text-[#E85002]">
                      {prediction ? fmtPct(prediction.p_xgb) : "—"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#EFEFEF]">
                    <div
                      className="h-full rounded-full bg-[#E85002] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (prediction?.p_xgb ?? 0) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-[#333333]">
                      CatBoost ({Math.round((prediction?.weights.catboost ?? data?.meta.blend_weights.catboost ?? 0.5) * 100)}%)
                    </span>
                    <span className="tabular-mono font-bold text-[#EA6113]">
                      {prediction ? fmtPct(prediction.p_cat) : "—"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#EFEFEF]">
                    <div
                      className="h-full rounded-full bg-[#F88F22] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (prediction?.p_cat ?? 0) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-[#333333]">
                      ExtraTrees ({Math.round((prediction?.weights.extratrees ?? data?.meta.blend_weights.extratrees ?? 0.1) * 100)}%)
                    </span>
                    <span className="tabular-mono font-bold text-[#111111]">
                      {prediction ? fmtPct(prediction.p_et) : "—"}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-[#EFEFEF]">
                    <div
                      className="h-full rounded-full bg-[#333333] transition-all duration-300"
                      style={{
                        width: `${Math.min(100, (prediction?.p_et ?? 0) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-2 text-xs text-[#333333]">
                  {prediction?.risk_memo || "Waiting for live score..."}
                </div>
              </div>
            </div>

            {prediction && prediction.triggers.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#D4D4D8] pt-3">
                {prediction.triggers.map((trig) => (
                  <span
                    key={trig}
                    className="inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#C10801]"
                  >
                    {trig}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Live XAI Waterfall */}
          <div className="soc-card p-4 sm:p-5">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-[#000000]">
                  Live Native TreeSHAP Waterfall (Top 8 Features)
                </h2>
                <p className="text-xs text-[#646464]">
                  XGBoost pred_contribs + CatBoost ShapValues updating live
                </p>
              </div>
            </div>
            <XaiWaterfallChart
              contributions={prediction?.xai_contributions ?? []}
              heightClass="h-[260px]"
            />
          </div>

          {/* Counterfactual Flip Engine */}
          <div className="soc-card p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-bold text-[#000000]">
                  <Sparkles className="h-4 w-4 text-[#E85002]" />
                  Counterfactual &ldquo;What Would Flip This Verdict?&rdquo;
                </h2>
                <p className="text-xs text-[#646464]">
                  {isFraud
                    ? `Minimal realistic changes that clear this transaction below ${((prediction?.threshold ?? 0.172) * 100).toFixed(1)}%`
                    : `Minimal realistic risk escalations that trigger a fraud alert (≥${((prediction?.threshold ?? 0.172) * 100).toFixed(1)}%)`}
                </p>
              </div>
            </div>

            {!prediction || prediction.counterfactuals.length === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] p-3 text-xs text-[#646464]">
                <AlertTriangle className="h-4 w-4 text-[#A7A7A7]" />
                No minimal counterfactual flips returned for this extreme input.
              </div>
            ) : (
              <div className="space-y-2.5">
                {prediction.counterfactuals.map((cf, idx) => {
                  const flipsToFraud = cf.new_fraud === 1;
                  return (
                    <div
                      key={`${cf.title}-${idx}`}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] p-3.5 transition hover:border-[#F88F22]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-[#000000]">
                          {cf.title}
                        </div>
                        <div className="tabular-mono mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[#646464]">
                          <span>
                            {fmtPct(prediction.p_blend)} →{" "}
                            <strong
                              className={
                                flipsToFraud
                                  ? "text-[#C10801]"
                                  : "text-[#15803D]"
                              }
                            >
                              {fmtPct(cf.new_p_blend)}
                            </strong>
                          </span>
                          <span
                            className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              flipsToFraud
                                ? "border border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                                : "border border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                            }`}
                          >
                            Verdict → {flipsToFraud ? "FRAUD (1)" : "SAFE (0)"}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          applyCounterfactualPatch(cf.title, cf.patch)
                        }
                        className="inline-flex w-full shrink-0 select-none items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#E85002] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#C10801] sm:w-auto sm:py-1.5"
                      >
                        Apply Patch &amp; Flip Verdict
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SandboxPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-24 animate-pulse rounded-2xl border border-[#D4D4D8] bg-white" />
          <div className="h-96 animate-pulse rounded-2xl border border-[#D4D4D8] bg-white" />
        </div>
      }
    >
      <SandboxInner />
    </Suspense>
  );
}

function SandboxInner() {
  const searchParams = useSearchParams();
  const txParam = searchParams.get("tx");
  const { data, backendOnline } = useSoc();

  const resolved = useMemo(() => {
    if (txParam && data) {
      const match = data.test_transactions.find(
        (t) => t.transaction_id.toUpperCase() === txParam.toUpperCase()
      );
      if (match) {
        return {
          key: `tx-${match.transaction_id}`,
          form: transactionToPredictRequest(match),
          label: `Test Row ${match.transaction_id} (Rank #${match.rank})`,
          txId: match.transaction_id,
        };
      }
    }
    return {
      key: "default-borderline",
      form: SANDBOX_PRESETS[1].payload,
      label: SANDBOX_PRESETS[1].label,
      txId: null as string | null,
    };
  }, [txParam, data]);

  return (
    <SandboxWorkspace
      key={resolved.key}
      data={data}
      backendOnline={backendOnline}
      initialForm={resolved.form}
      initialLabel={resolved.label}
      initialTxId={resolved.txId}
    />
  );
}
