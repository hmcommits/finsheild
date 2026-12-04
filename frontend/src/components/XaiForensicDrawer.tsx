"use client";

import React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  FlaskConical,
  ShieldAlert,
  X,
} from "lucide-react";
import { RiskGauge } from "./RiskGauge";
import { XaiWaterfallChart } from "./XaiWaterfallChart";
import { useSoc } from "./SocContext";
import { fmtCurrency, fmtHour, fmtPct } from "@/lib/format";
import type { TestTransaction } from "@/lib/types";

interface XaiForensicDrawerProps {
  transaction: TestTransaction | null;
  threshold?: number;
  onClose: () => void;
}

export function XaiForensicDrawer({
  transaction,
  threshold = 0.172,
  onClose,
}: XaiForensicDrawerProps) {
  const router = useRouter();
  const { data, openCopilot } = useSoc();

  if (!transaction) return null;

  const isFraud = transaction.fraud === 1;
  const weights = data?.meta.blend_weights ?? {
    xgboost: 0.4,
    catboost: 0.5,
    extratrees: 0.1,
  };

  const handleOpenSandbox = () => {
    const txId = transaction.transaction_id;
    onClose();
    router.push(`/sandbox?tx=${encodeURIComponent(txId)}`);
  };

  const handleAskCopilot = () => {
    const txId = transaction.transaction_id;
    onClose();
    openCopilot({
      prompt: `Explain ${txId} and its primary XAI fraud drivers.`,
      txId,
    });
  };

  const telemetryRows = [
    { label: "Amount", value: fmtCurrency(transaction.amount) },
    {
      label: "Avg Tx Spend",
      value: fmtCurrency(transaction.average_transaction_amount),
    },
    {
      label: "Spend Ratio",
      value:
        transaction.amt_ratio !== null ? `${transaction.amt_ratio}×` : "Missing",
    },
    { label: "Hour (24h)", value: fmtHour(transaction.transaction_hour) },
    { label: "Channel", value: transaction.transaction_type },
    { label: "Device Type", value: transaction.device_type },
    {
      label: "New Device",
      value: transaction.new_device === 1 ? "YES (1)" : "NO (0)",
    },
    {
      label: "International",
      value: transaction.international_transaction === 1 ? "YES (1)" : "NO (0)",
    },
    {
      label: "Failed Attempts",
      value: String(transaction.failed_attempts),
    },
    {
      label: "Location Risk",
      value:
        transaction.location_risk !== null
          ? `${transaction.location_risk}/100`
          : "Missing",
    },
    {
      label: "Merchant Risk",
      value:
        transaction.merchant_risk !== null
          ? `${transaction.merchant_risk}/100`
          : "Missing",
    },
    {
      label: "1h Tx Velocity",
      value: `${transaction.transactions_last_1h} tx`,
    },
    {
      label: "Account Age",
      value: `${transaction.account_age_days.toLocaleString()}d`,
    },
    {
      label: "Prior Tx Count",
      value: transaction.previous_transactions.toLocaleString(),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30 backdrop-blur-xs">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-[#D4D4D8] bg-[#FFFFFF] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#D4D4D8] px-4 py-3.5 sm:items-center sm:px-6 sm:py-4">
          <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-3">
            <span className="tabular-mono text-lg font-extrabold text-[#000000]">
              {transaction.transaction_id}
            </span>
            <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#D4D4D8] bg-[#F3F4F6] px-2.5 py-0.5 text-xs font-semibold text-[#333333]">
              Rank #{transaction.rank} of 2,000
            </span>
            {isFraud ? (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-3 py-0.5 text-xs font-bold text-[#C10801]">
                <ShieldAlert className="h-3.5 w-3.5" />
                FLAGGED: FRAUD (1)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-3 py-0.5 text-xs font-bold text-[#15803D]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                CLEARED: SAFE (0)
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 select-none rounded-lg border border-[#D4D4D8] bg-[#F9F9F9] p-1.5 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#000000]"
            aria-label="Close drawer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:space-y-5 sm:px-6 sm:py-5">
          {/* Gauge & Ensemble Split */}
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-[#D4D4D8] bg-[#F9F9F9] p-4 sm:grid-cols-2">
            <div className="flex items-center justify-center">
              <RiskGauge
                probability={transaction.p_blend}
                threshold={threshold}
                size="md"
              />
            </div>
            <div className="flex flex-col justify-center space-y-2.5">
              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#333333]">
                    XGBoost ({Math.round(weights.xgboost * 100)}%)
                  </span>
                  <span className="tabular-mono font-bold text-[#E85002]">
                    {fmtPct(transaction.p_xgb)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full rounded-full bg-[#E85002] transition-all"
                    style={{ width: `${Math.min(100, transaction.p_xgb * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#333333]">
                    CatBoost ({Math.round(weights.catboost * 100)}%)
                  </span>
                  <span className="tabular-mono font-bold text-[#EA6113]">
                    {fmtPct(transaction.p_cat)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full rounded-full bg-[#F88F22] transition-all"
                    style={{ width: `${Math.min(100, transaction.p_cat * 100)}%` }}
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#333333]">
                    ExtraTrees ({Math.round(weights.extratrees * 100)}%)
                  </span>
                  <span className="tabular-mono font-bold text-[#111111]">
                    {fmtPct(transaction.p_et)}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full rounded-full bg-[#333333] transition-all"
                    style={{ width: `${Math.min(100, transaction.p_et * 100)}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[#D4D4D8] bg-white px-3 py-2 text-xs">
                <span className="text-[#646464]">Ensemble Spread (Max − Min)</span>
                <span
                  className={`tabular-mono font-bold ${
                    transaction.model_gap > 0.1
                      ? "text-[#EA6113]"
                      : "text-[#111111]"
                  }`}
                >
                  {fmtPct(transaction.model_gap)}
                </span>
              </div>
            </div>
          </div>

          {/* Risk Memo & Triggers */}
          <div className="rounded-2xl border border-[#D4D4D8] bg-white p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-bold tracking-wider text-[#E85002] uppercase">
              <AlertTriangle className="h-3.5 w-3.5" />
              Forensic Risk Memo
            </div>
            <p className="text-sm leading-relaxed text-[#333333]">
              {transaction.risk_memo}
            </p>
            {transaction.triggers.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {transaction.triggers.map((trig) => (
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

          {/* Native TreeSHAP Waterfall */}
          <div className="rounded-2xl border border-[#D4D4D8] bg-white p-4">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-[#000000]">
                  Native TreeSHAP XAI Attribution (XGBoost + CatBoost)
                </h3>
                <p className="text-xs text-[#646464]">
                  Orange-crimson pushes risk up (+); emerald mitigates risk (−)
                </p>
              </div>
            </div>
            <XaiWaterfallChart
              contributions={transaction.xai_contributions}
              heightClass="h-[240px]"
            />
          </div>

          {/* Raw Transaction Telemetry */}
          <div className="rounded-2xl border border-[#D4D4D8] bg-white p-4">
            <h3 className="mb-3 text-xs font-bold tracking-wider text-[#646464] uppercase">
              Raw Transaction Features
            </h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5">
              {telemetryRows.map((row) => (
                <div
                  key={row.label}
                  className="min-w-0 rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-2 sm:px-3"
                >
                  <div className="text-[11px] text-[#646464]">{row.label}</div>
                  <div
                    className={`tabular-mono mt-0.5 truncate text-xs font-bold ${
                      row.value === "Missing"
                        ? "text-[#EA6113]"
                        : "text-[#111111]"
                    }`}
                  >
                    {row.value}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col gap-2.5 border-t border-[#D4D4D8] bg-[#F9F9F9] px-4 py-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:py-4">
          <button
            type="button"
            onClick={handleAskCopilot}
            className="inline-flex w-full select-none items-center justify-center gap-2 rounded-full border border-[#D4D4D8] bg-white px-4 py-2.5 text-xs font-semibold text-[#111111] transition hover:border-[#F88F22] hover:bg-[#FFF3E8] sm:w-auto sm:py-2"
          >
            <Bot className="h-4 w-4 text-[#E85002]" />
            Ask Copilot About This Transaction
          </button>
          <button
            type="button"
            onClick={handleOpenSandbox}
            className="inline-flex w-full select-none items-center justify-center gap-2 rounded-full bg-[#E85002] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#C10801] sm:w-auto sm:py-2"
          >
            <FlaskConical className="h-4 w-4" />
            Open in Sandbox →
          </button>
        </div>
      </aside>
    </div>
  );
}
