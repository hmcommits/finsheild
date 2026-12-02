"use client";

import React, { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ShieldCheck, SlidersHorizontal, TrendingUp } from "lucide-react";
import { DataGuard } from "@/components/DataGuard";
import { fmtPct } from "@/lib/format";
import { useIsClient, useIsMobile } from "@/lib/useIsClient";
import type { DashboardData, RiskHeatmapCell } from "@/lib/types";

const HEATMAP_BINS = ["0-25", "25-50", "50-75", "75-100"] as const;

function heatCellColors(rate: number): {
  bg: string;
  border: string;
  text: string;
} {
  if (rate >= 20) {
    return { bg: "#C10801", border: "#990600", text: "#FFFFFF" };
  }
  if (rate >= 16) {
    return { bg: "#E85002", border: "#C10801", text: "#FFFFFF" };
  }
  if (rate >= 12) {
    return { bg: "#F88F22", border: "#EA6113", text: "#111111" };
  }
  if (rate >= 9) {
    return { bg: "#FBB931", border: "#F88F22", text: "#111111" };
  }
  if (rate >= 6) {
    return { bg: "#FFE3B3", border: "#FBB931", text: "#111111" };
  }
  return { bg: "#FFF7ED", border: "#FFE3B3", text: "#111111" };
}

function DefenseContent({ data }: { data: DashboardData }) {
  const mounted = useIsClient();
  const isMobile = useIsMobile();
  const [selectedThr, setSelectedThr] = useState<number>(
    data.meta.chosen_threshold
  );
  const [hoveredCell, setHoveredCell] = useState<RiskHeatmapCell | null>(null);

  const {
    threshold_curve,
    model_comparison,
    feature_importance,
    eda_forensics,
    meta,
  } = data;

  const activePoint = useMemo(() => {
    let best = threshold_curve[0];
    let bestDiff = Math.abs(best.thr - selectedThr);
    for (const pt of threshold_curve) {
      const diff = Math.abs(pt.thr - selectedThr);
      if (diff < bestDiff) {
        best = pt;
        bestDiff = diff;
      }
    }
    return best;
  }, [threshold_curve, selectedThr]);

  const heatmapLookup = useMemo(() => {
    const map = new Map<string, RiskHeatmapCell>();
    for (const cell of eda_forensics.risk_heatmap) {
      map.set(`${cell.loc_bin}|${cell.merch_bin}`, cell);
    }
    return map;
  }, [eda_forensics.risk_heatmap]);

  const isOptimal = Math.abs(activePoint.thr - meta.chosen_threshold) < 0.003;
  const isTrap = Math.abs(activePoint.thr - 0.5) < 0.003;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#000000] sm:text-2xl">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[#E85002]" />
            Threshold Lab, Model Showdown &amp; Data Forensics
          </h1>
          <p className="mt-1 text-xs text-[#646464] sm:text-sm">
            Out-of-fold validation evidence computed directly from training and{" "}
            <span className="tabular-mono font-mono font-semibold text-[#111111]">
              train.csv
            </span>{" "}
            (8,000 rows).
          </p>
        </div>
      </div>

      {/* Section 1: Interactive Threshold Lab */}
      <section className="soc-card space-y-5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#000000]">
              <SlidersHorizontal className="h-4 w-4 text-[#E85002]" />
              Interactive OOF Threshold &amp; Confusion Matrix Lab
            </h2>
            <p className="text-xs text-[#646464]">
              Sweep cutoff from <span className="tabular-mono">0.050</span> to{" "}
              <span className="tabular-mono">0.500</span> to see why{" "}
              <span className="tabular-mono font-semibold text-[#C10801]">
                0.500
              </span>{" "}
              collapses F1 while{" "}
              <span className="tabular-mono font-semibold text-[#E85002]">
                {meta.chosen_threshold.toFixed(3)}
              </span>{" "}
              maximizes F1 &amp; Recall
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={() => setSelectedThr(0.5)}
              className={`rounded-full border px-3 py-1.5 text-center text-[11px] font-bold transition sm:whitespace-nowrap sm:px-3.5 sm:text-xs ${
                isTrap
                  ? "border-[#C10801] bg-[#C10801] text-white"
                  : "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801] hover:bg-[#FFE3D8]"
              }`}
            >
              See Default 0.50 Trap
            </button>
            <button
              type="button"
              onClick={() => setSelectedThr(meta.chosen_threshold)}
              className={`rounded-full border px-3 py-1.5 text-center text-[11px] font-bold transition sm:whitespace-nowrap sm:px-3.5 sm:text-xs ${
                isOptimal
                  ? "border-[#E85002] bg-[#E85002] text-white shadow-xs"
                  : "border-[#FFE3B3] bg-[#FFF3E8] text-[#E85002] hover:bg-[#FFE3B3]"
              }`}
            >
              Jump to Optimal {meta.chosen_threshold.toFixed(3)}
            </button>
          </div>
        </div>

        {/* Slider Control + Live KPI Readout */}
        <div className="rounded-2xl border border-[#EAECEF] bg-[#F9F9F9] p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-[#646464]">
                Active Cutoff:
              </span>
              <span className="tabular-mono text-2xl font-extrabold text-[#E85002]">
                {activePoint.thr.toFixed(3)}
              </span>
              {isOptimal && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                  Smoothed OOF Peak
                </span>
              )}
              {isTrap && (
                <span className="inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-0.5 text-[10px] font-bold text-[#C10801]">
                  0.50 Collapse Zone
                </span>
              )}
            </div>

            <div className="tabular-mono grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:flex sm:w-auto sm:flex-wrap sm:gap-4">
              <div>
                <span className="text-[#646464]">OOF F1: </span>
                <strong className="text-[#000000]">
                  {activePoint.f1.toFixed(4)}
                </strong>
              </div>
              <div>
                <span className="text-[#646464]">Recall (#1): </span>
                <strong className="text-[#EA6113]">
                  {fmtPct(activePoint.recall)}
                </strong>
              </div>
              <div>
                <span className="text-[#646464]">Precision (#2): </span>
                <strong className="text-[#15803D]">
                  {fmtPct(activePoint.precision)}
                </strong>
              </div>
              <div>
                <span className="text-[#646464]">Accuracy: </span>
                <strong className="text-[#111111]">
                  {fmtPct(activePoint.accuracy)}
                </strong>
              </div>
              <div>
                <span className="text-[#646464]">Test Flagged: </span>
                <strong className="text-[#C10801]">
                  {activePoint.test_flagged.toLocaleString()}
                </strong>
              </div>
            </div>
          </div>

          <input
            type="range"
            min={0.05}
            max={0.5}
            step={0.005}
            value={activePoint.thr}
            onChange={(e) => setSelectedThr(Number(e.target.value))}
            className="mt-3 w-full accent-[#E85002]"
            aria-label="OOF Decision Threshold Slider"
          />
        </div>

        {/* Multi-Line Curve + Live 2x2 Confusion Matrix */}
        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
          <div className="h-[270px] w-full min-w-0 sm:h-[320px] lg:col-span-2">
            {!mounted ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart
                  data={threshold_curve}
                  margin={{
                    top: 18,
                    right: isMobile ? 10 : 20,
                    left: 0,
                    bottom: 8,
                  }}
                >
                  <CartesianGrid stroke="#EFEFEF" strokeDasharray="3 3" />
                  <XAxis
                    dataKey="thr"
                    type="number"
                    domain={[0.05, 0.5]}
                    tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                    tickFormatter={(v: number) => v.toFixed(2)}
                    axisLine={{ stroke: "#E5E7EB" }}
                  />
                  <YAxis
                    width={isMobile ? 32 : 40}
                    domain={[0, 1]}
                    tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                    tickFormatter={(v: number) => v.toFixed(1)}
                    axisLine={{ stroke: "#E5E7EB" }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const p = payload[0].payload as (typeof threshold_curve)[number];
                      return (
                        <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                          <div className="tabular-mono font-bold text-white">
                            Threshold {p.thr.toFixed(3)}
                          </div>
                          <div className="tabular-mono mt-1.5 space-y-1">
                            <div className="text-[#F88F22]">
                              Smoothed F1: {p.f1_smooth.toFixed(4)}
                            </div>
                            <div className="text-[#D1D5DB]">
                              Raw F1: {p.f1.toFixed(4)}
                            </div>
                            <div className="text-white">
                              Recall: {fmtPct(p.recall)}
                            </div>
                            <div className="text-[#34D399]">
                              Precision: {fmtPct(p.precision)}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "12px" }}
                    formatter={(value) => (
                      <span className="text-[#333333]">{value}</span>
                    )}
                  />
                  <ReferenceLine
                    x={activePoint.thr}
                    stroke="#C10801"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    label={{
                      value: `THR ${activePoint.thr.toFixed(3)}`,
                      position: "top",
                      fill: "#C10801",
                      fontSize: isMobile ? 9 : 11,
                      fontWeight: 700,
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="f1_smooth"
                    name="F1 (Smoothed)"
                    stroke="#E85002"
                    strokeWidth={2.5}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="f1"
                    name="F1 (Raw)"
                    stroke="#F88F22"
                    strokeWidth={1.75}
                    strokeDasharray="4 4"
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="recall"
                    name="Recall (Tie-Breaker #1)"
                    stroke="#000000"
                    strokeWidth={2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="precision"
                    name="Precision (Tie-Breaker #2)"
                    stroke="#10B981"
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* 2x2 Confusion Matrix */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#EAECEF] bg-[#F9F9F9] p-4">
            <div>
              <h3 className="text-xs font-bold tracking-wider text-[#646464] uppercase">
                Live OOF 2×2 Confusion Matrix
              </h3>
              <p className="mt-0.5 text-[11px] text-[#737373]">
                Mean counts across CV seeds on 8,000 labeled rows
              </p>

              <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-2.5">
                <div className="rounded-xl border border-[#BBF7D0] bg-[#ECFDF5] p-3">
                  <div className="text-[10px] font-bold text-[#15803D] uppercase">
                    True Positive (TP)
                  </div>
                  <div className="tabular-mono mt-1 text-xl font-extrabold text-[#111111] sm:text-2xl">
                    {activePoint.tp.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-medium text-[#15803D]">
                    Frauds Caught
                  </div>
                </div>

                <div className="rounded-xl border border-[#FFE3B3] bg-[#FFF7EB] p-3">
                  <div className="text-[10px] font-bold text-[#EA6113] uppercase">
                    False Positive (FP)
                  </div>
                  <div className="tabular-mono mt-1 text-xl font-extrabold text-[#111111] sm:text-2xl">
                    {activePoint.fp.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-medium text-[#EA6113]">
                    False Alarms
                  </div>
                </div>

                <div className="rounded-xl border border-[#FBCFC2] bg-[#FFF1EC] p-3">
                  <div className="text-[10px] font-bold text-[#C10801] uppercase">
                    False Negative (FN)
                  </div>
                  <div className="tabular-mono mt-1 text-xl font-extrabold text-[#111111] sm:text-2xl">
                    {activePoint.fn.toLocaleString()}
                  </div>
                  <div className="text-[10px] font-medium text-[#C10801]">
                    Missed Frauds
                  </div>
                </div>

                <div className="rounded-xl border border-[#EAECEF] bg-white p-3">
                  <div className="text-[10px] font-bold text-[#646464] uppercase">
                    True Negative (TN)
                  </div>
                  <div className="tabular-mono mt-1 text-xl font-extrabold text-[#111111] sm:text-2xl">
                    {activePoint.tn.toLocaleString()}
                  </div>
                  <div className="text-[10px] text-[#737373]">Cleared Safe</div>
                </div>
              </div>
            </div>

            <div className="tabular-mono mt-4 flex flex-wrap justify-between gap-2 border-t border-[#EAECEF] pt-3 text-[11px] font-medium text-[#646464]">
              <span>OOF Flag Rate: {fmtPct(activePoint.oof_flag_rate)}</span>
              <span>Test Flagged: {activePoint.test_flagged}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Section 2: Model Showdown + Top Global TreeSHAP Importances */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
        <div className="soc-card p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-[#000000]">
              CV Model Showdown (F1 &amp; ROC-AUC)
            </h2>
            <p className="text-xs text-[#646464]">
              Default 0.50 trees collapse; shallow regularized XGBoost +
              CatBoost + ExtraTrees ensemble dominates across F1, ROC-AUC, and
              PR-AUC
            </p>
          </div>

          <div className="h-[260px] w-full min-w-0">
            {!mounted ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={model_comparison}
                  layout="vertical"
                  margin={{
                    top: 6,
                    right: isMobile ? 10 : 20,
                    left: isMobile ? 0 : 12,
                    bottom: 6,
                  }}
                >
                  <CartesianGrid
                    stroke="#EFEFEF"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, 0.85]}
                    tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                    axisLine={{ stroke: "#E5E7EB" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={isMobile ? 112 : 178}
                    tick={{
                      fill: "#333333",
                      fontSize: isMobile ? 10 : 11,
                      fontWeight: 500,
                    }}
                    tickFormatter={(v: string) =>
                      isMobile && v.length > 16 ? `${v.slice(0, 15)}…` : v
                    }
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const m = payload[0].payload as (typeof model_comparison)[number];
                      return (
                        <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                          <div className="font-bold text-white">{m.name}</div>
                          <div className="tabular-mono mt-1.5 space-y-0.5 text-[#D1D5DB]">
                            <div className="text-[#F88F22]">
                              F1: {m.f1.toFixed(4)} (th={m.threshold})
                            </div>
                            <div>ROC-AUC: {m.auc.toFixed(4)}</div>
                            <div>PR-AUC: {m.pr_auc.toFixed(4)}</div>
                            <div>
                              Recall: {fmtPct(m.recall)} | Prec:{" "}
                              {fmtPct(m.precision)}
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "12px" }}
                    formatter={(value) => (
                      <span className="text-[#333333]">{value}</span>
                    )}
                  />
                  <Bar
                    dataKey="f1"
                    name="CV F1 Score"
                    radius={[0, 4, 4, 0]}
                    barSize={12}
                  >
                    {model_comparison.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={entry.highlight ? "#E85002" : "#D1D5DB"}
                      />
                    ))}
                  </Bar>
                  <Bar
                    dataKey="auc"
                    name="ROC-AUC"
                    fill="#141414"
                    fillOpacity={0.82}
                    radius={[0, 4, 4, 0]}
                    barSize={12}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Global TreeSHAP Importances */}
        <div className="soc-card p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="text-sm font-bold text-[#000000]">
              Top Global TreeSHAP Importances (XGBoost + CatBoost)
            </h2>
            <p className="text-xs text-[#646464]">
              Mean |TreeSHAP| magnitude across 2,000 test transactions (orange =
              risk up, emerald = protective)
            </p>
          </div>
          <div className="h-[260px] w-full min-w-0">
            {!mounted ? (
              <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={feature_importance.slice(0, 10)}
                  layout="vertical"
                  margin={{
                    top: 6,
                    right: isMobile ? 10 : 20,
                    left: isMobile ? 0 : 10,
                    bottom: 6,
                  }}
                >
                  <CartesianGrid
                    stroke="#EFEFEF"
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                    axisLine={{ stroke: "#E5E7EB" }}
                  />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={isMobile ? 108 : 165}
                    tick={{
                      fill: "#333333",
                      fontSize: isMobile ? 10 : 11,
                      fontWeight: 500,
                    }}
                    tickFormatter={(v: string) =>
                      isMobile && v.length > 15 ? `${v.slice(0, 14)}…` : v
                    }
                    axisLine={false}
                    tickLine={false}
                  />
                  <ReferenceLine x={0} stroke="#D1D5DB" />
                  <Tooltip
                    cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const f = payload[0].payload as (typeof feature_importance)[number];
                      return (
                        <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                          <div className="font-bold text-white">{f.label}</div>
                          <div className="tabular-mono mt-1 text-[#F88F22]">
                            TreeSHAP: {f.coef >= 0 ? "+" : ""}
                            {f.coef.toFixed(4)}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="coef"
                    name="TreeSHAP Impact"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  >
                    {feature_importance.slice(0, 10).map((f) => (
                      <Cell
                        key={f.feature}
                        fill={f.coef >= 0 ? "#E85002" : "#10B981"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Section 3: train.csv Data Forensics (3 Real Charts) */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold tracking-wider text-[#333333] uppercase">
            <TrendingUp className="h-4 w-4 text-[#E85002]" />
            train.csv Forensic Discoveries (Baseline Fraud Rate:{" "}
            <span className="tabular-mono text-[#E85002]">
              {eda_forensics.baseline_fraud_rate}%
            </span>
            )
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-2">
          {/* Forensic 1: Hourly Fraud Rate */}
          <div className="soc-card p-4 sm:p-5">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-[#000000]">
                1. Fraud Rate by Hour (00:00–23:00)
              </h3>
              <p className="text-xs text-[#646464]">
                Midnight window (
                <span className="font-semibold text-[#E85002]">23:00–04:00</span>)
                surges above the {eda_forensics.baseline_fraud_rate}% dataset
                baseline
              </p>
            </div>
            <div className="h-[260px] w-full min-w-0">
              {!mounted ? (
                <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
              ) : (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={eda_forensics.by_hour}
                    margin={{ top: 14, right: 12, left: 0, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="hourSunsetGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E85002" stopOpacity={0.95} />
                        <stop offset="60%" stopColor="#F88F22" stopOpacity={0.75} />
                        <stop offset="100%" stopColor="#FFE3B3" stopOpacity={0.4} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="#EFEFEF"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="hour"
                      tick={{ fill: "#646464", fontSize: 10 }}
                      tickFormatter={(h: number) =>
                        `${String(h).padStart(2, "0")}`
                      }
                      axisLine={{ stroke: "#E5E7EB" }}
                    />
                    <YAxis
                      width={isMobile ? 34 : 42}
                      tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                      tickFormatter={(v: number) => `${v}%`}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload as (typeof eda_forensics.by_hour)[number];
                        return (
                          <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                            <div className="tabular-mono font-bold text-white">
                              Hour {pt.label}
                            </div>
                            <div className="tabular-mono mt-1 text-[#D1D5DB]">
                              Fraud Rate:{" "}
                              <strong
                                className={
                                  pt.is_night ? "text-[#F88F22]" : "text-white"
                                }
                              >
                                {pt.fraud_rate}%
                              </strong>{" "}
                              ({pt.frauds}/{pt.count})
                            </div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine
                      y={eda_forensics.baseline_fraud_rate}
                      stroke="#646464"
                      strokeDasharray="4 4"
                    />
                    <Bar dataKey="fraud_rate" radius={[4, 4, 0, 0]}>
                      {eda_forensics.by_hour.map((pt) => (
                        <Cell
                          key={pt.hour}
                          fill={pt.is_night ? "url(#hourSunsetGrad)" : "#E5E7EB"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Forensic 2: Spend Ratio Cliff */}
          <div className="soc-card p-4 sm:p-5">
            <div className="mb-3">
              <h3 className="text-sm font-bold text-[#000000]">
                2. Spend-to-Average Ratio Cliff
              </h3>
              <p className="text-xs text-[#646464]">
                Fraud jumps sharply once spend crosses{" "}
                <span className="font-semibold text-[#E85002]">
                  &gt; 3× average
                </span>
              </p>
            </div>
            <div className="h-[260px] w-full min-w-0">
              {!mounted ? (
                <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
              ) : (
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <BarChart
                    data={eda_forensics.by_ratio_bin}
                    margin={{ top: 14, right: 12, left: 0, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id="ratioSunsetGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#E85002" stopOpacity={0.95} />
                        <stop offset="60%" stopColor="#F88F22" stopOpacity={0.75} />
                        <stop offset="100%" stopColor="#FFE3B3" stopOpacity={0.4} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      stroke="#EFEFEF"
                      strokeDasharray="3 3"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="bin"
                      tick={{ fill: "#646464", fontSize: 11 }}
                      axisLine={{ stroke: "#E5E7EB" }}
                    />
                    <YAxis
                      width={isMobile ? 34 : 42}
                      tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
                      tickFormatter={(v: number) => `${v}%`}
                      axisLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const pt = payload[0].payload as (typeof eda_forensics.by_ratio_bin)[number];
                        return (
                          <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                            <div className="tabular-mono font-bold text-white">
                              Spend Ratio {pt.bin}
                            </div>
                            <div className="tabular-mono mt-1 text-[#D1D5DB]">
                              Fraud Rate:{" "}
                              <strong
                                className={
                                  pt.is_spike ? "text-[#F88F22]" : "text-white"
                                }
                              >
                                {pt.fraud_rate}%
                              </strong>{" "}
                              ({pt.frauds}/{pt.count})
                            </div>
                          </div>
                        );
                      }}
                    />
                    <ReferenceLine
                      y={eda_forensics.baseline_fraud_rate}
                      stroke="#646464"
                      strokeDasharray="4 4"
                    />
                    <Bar dataKey="fraud_rate" radius={[4, 4, 0, 0]}>
                      {eda_forensics.by_ratio_bin.map((pt) => (
                        <Cell
                          key={pt.bin}
                          fill={pt.is_spike ? "url(#ratioSunsetGrad)" : "#E5E7EB"}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Forensic 3: 4x4 Location Risk x Merchant Risk Heatmap */}
        <div className="soc-card p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[#000000]">
                3. Location Risk × Merchant Risk 4×4 Heatmap
              </h3>
              <p className="text-xs text-[#646464]">
                Additive compound risk across quartiles in{" "}
                <span className="tabular-mono font-mono">train.csv</span>
                <span className="ml-1.5 text-[11px] text-[#EA6113] sm:hidden">
                  (Tap cell · swipe →)
                </span>
              </p>
            </div>
            {hoveredCell && (
              <div className="tabular-mono inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[#2A2A2A] bg-[#141414] px-3 py-1.5 text-[11px] text-white shadow-md sm:rounded-full sm:px-3.5 sm:text-xs">
                Loc {hoveredCell.loc_bin} × Merch {hoveredCell.merch_bin}:{" "}
                <strong className="text-[#F88F22]">
                  {hoveredCell.fraud_rate}%
                </strong>{" "}
                ({hoveredCell.frauds} frauds / {hoveredCell.count} tx)
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[430px] border-separate border-spacing-1.5 text-center text-xs sm:min-w-[540px] sm:border-spacing-2">
              <thead>
                <tr>
                  <th className="px-2 py-1 text-left text-[11px] font-bold text-[#646464]">
                    Location ↓ / Merchant →
                  </th>
                  {HEATMAP_BINS.map((mBin) => (
                    <th
                      key={mBin}
                      className="tabular-mono px-2 py-1 text-[11px] font-bold text-[#333333]"
                    >
                      Merch {mBin}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HEATMAP_BINS.map((lBin) => (
                  <tr key={lBin}>
                    <td className="tabular-mono px-2 py-2 text-left text-[11px] font-bold text-[#333333]">
                      Loc {lBin}
                    </td>
                    {HEATMAP_BINS.map((mBin) => {
                      const cell = heatmapLookup.get(`${lBin}|${mBin}`);
                      if (!cell) {
                        return (
                          <td
                            key={mBin}
                            className="rounded-xl border border-[#EAECEF] bg-[#F9F9F9] p-2 text-[#A7A7A7] sm:p-3"
                          >
                            —
                          </td>
                        );
                      }
                      const palette = heatCellColors(cell.fraud_rate);
                      return (
                        <td
                          key={mBin}
                          onClick={() => setHoveredCell(cell)}
                          onMouseEnter={() => setHoveredCell(cell)}
                          onMouseLeave={() => setHoveredCell(null)}
                          style={{
                            backgroundColor: palette.bg,
                            borderColor: palette.border,
                            color: palette.text,
                          }}
                          className="cursor-pointer rounded-xl border p-2 transition hover:scale-[1.02] sm:p-3"
                        >
                          <div className="tabular-mono text-sm font-extrabold sm:text-base">
                            {cell.fraud_rate.toFixed(2)}%
                          </div>
                          <div className="tabular-mono mt-0.5 text-[10px] opacity-85">
                            {cell.frauds} / {cell.count} tx
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function DefensePage() {
  return (
    <DataGuard>
      {(data) => <DefenseContent data={data} />}
    </DataGuard>
  );
}
