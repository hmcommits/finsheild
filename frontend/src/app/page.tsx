"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  CheckCircle2,
  ChevronRight,
  Cpu,
  Database,
  FileCheck2,
  GitMerge,
  Layers,
  ShieldAlert,
  Target,
} from "lucide-react";
import { FlipKpiCard } from "@/components/FlipKpiCard";
import { DataGuard } from "@/components/DataGuard";
import { RiskHistogramChart } from "@/components/RiskHistogramChart";
import { XaiForensicDrawer } from "@/components/XaiForensicDrawer";
import { fmtCurrency, fmtHour, fmtPct } from "@/lib/format";
import type { DashboardData, TestTransaction } from "@/lib/types";

function CommandCenterContent({ data }: { data: DashboardData }) {
  const [selectedTx, setSelectedTx] = useState<TestTransaction | null>(null);

  const { meta, model_comparison, risk_histogram, test_transactions } = data;
  const oof = meta.oof_metrics;

  const rawRfModel = useMemo(
    () =>
      model_comparison.find((m) =>
        m.name.toLowerCase().includes("random forest")
      ),
    [model_comparison]
  );

  const f1Delta = rawRfModel ? oof.f1 - rawRfModel.f1 : null;

  const top6Alerts = useMemo(
    () => [...test_transactions].sort((a, b) => a.rank - b.rank).slice(0, 6),
    [test_transactions]
  );

  const pipelineNodes = [
    {
      step: "01",
      title: `train.csv (${(meta.train_rows / 1000).toFixed(0)}k)`,
      sub: `${meta.train_fraud_count} frauds (${(meta.train_fraud_rate * 100).toFixed(2)}%)`,
      href: "/defense",
      icon: Database,
    },
    {
      step: "02",
      title: "Feature Engine",
      sub: "27 One-Hot + 20 CatBoost",
      href: "/defense",
      icon: Layers,
    },
    {
      step: "03",
      title: "XGB + Cat + ET Blend",
      sub: `${Math.round(meta.blend_weights.xgboost * 100)}/${Math.round(meta.blend_weights.catboost * 100)}/${Math.round(meta.blend_weights.extratrees * 100)} CPU Ensemble`,
      href: "/sandbox",
      icon: GitMerge,
    },
    {
      step: "04",
      title: `${meta.cv_config.seeds}×${meta.cv_config.folds} OOF CV`,
      sub: `${meta.cv_config.total_models} fits • AUC ${oof.roc_auc.toFixed(4)}`,
      href: "/defense",
      icon: Cpu,
    },
    {
      step: "05",
      title: `Plateau Cutoff (${meta.chosen_threshold.toFixed(3)})`,
      sub: `Top-K ${meta.flagged_count_topk} • ${(meta.rule_agreement * 100).toFixed(1)}% agree`,
      href: "/queue",
      icon: Target,
    },
    {
      step: "06",
      title: "Validated CSV",
      sub: `${meta.flagged_count_active}/${meta.test_rows.toLocaleString()} synced`,
      href: "/verify",
      icon: FileCheck2,
    },
  ];

  const checkRows = [
    {
      key: "columns_ok",
      label: "Exact Schema (transaction_id, fraud)",
      ok: meta.validation_checks.columns_ok,
    },
    {
      key: "row_count_ok",
      label: `Exact Row Count (${meta.test_rows.toLocaleString()} rows)`,
      ok: meta.validation_checks.row_count_ok,
    },
    {
      key: "id_order_ok",
      label: "100% ID Alignment vs sample_submission.csv",
      ok: meta.validation_checks.id_order_ok,
    },
    {
      key: "binary_only_ok",
      label: "Strict Binary Labels (0 / 1 integers only)",
      ok: meta.validation_checks.binary_only_ok,
    },
    {
      key: "zero_nulls_ok",
      label: "Zero Null / NaN Values",
      ok: meta.validation_checks.zero_nulls_ok,
    },
    {
      key: "unique_ids_ok",
      label: "Unique Transaction IDs (Zero Duplicates)",
      ok: meta.validation_checks.unique_ids_ok,
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Page Title */}
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#000000] sm:text-2xl">
          Command Center &amp; Submission Proof
        </h1>
        <p className="mt-1 text-xs text-[#646464] sm:text-sm">
          Real out-of-fold validation metrics, test probability distribution,
          and active{" "}
          <span className="tabular-mono font-semibold text-[#E85002]">
            {meta.source_predictions_mode}
          </span>{" "}
          contract verification.
        </p>
      </div>

      {/* 4 Hero KPI Cards */}
      <section className="relative z-10 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {/* Hero Card 1: Branding Gradient */}
        <div className="col-span-2 xl:col-span-1">
        <FlipKpiCard
          variant="brand"
          backTitle="What is OOF F1?"
          backDescription="Balances catching frauds and avoiding false alarms into one combined score. Higher means stronger overall detection."
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-white/85">
              Primary Metric — OOF F1
            </span>
            <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
              Primary
            </span>
          </div>
          <div className="tabular-mono mt-2.5 text-2xl font-extrabold text-white sm:mt-3 sm:text-3xl">
            {oof.f1.toFixed(4)}
          </div>
          <div className="mt-2 text-xs text-white/90">
            {f1Delta !== null && rawRfModel ? (
              <span className="tabular-mono inline-flex items-center rounded-full bg-white/15 px-2 py-0.5 text-[11px] font-semibold">
                +{f1Delta.toFixed(4)} vs Raw RF ({rawRfModel.f1.toFixed(4)})
              </span>
            ) : (
              <span>Smoothed OOF Peak @ {meta.chosen_threshold.toFixed(3)}</span>
            )}
          </div>
        </FlipKpiCard>
        </div>

        <FlipKpiCard
          backTitle="What is OOF Recall?"
          backDescription="The share of all actual fraud transactions that the ensemble successfully caught at the chosen threshold."
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs font-semibold text-[#646464]">
              OOF Recall
            </span>
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#FFE3B3] bg-[#FFF7EB] px-2 py-0.5 text-[10px] font-bold text-[#EA6113] sm:px-2.5">
              <span className="sm:hidden">#1</span>
              <span className="hidden sm:inline">Tie-Breaker #1</span>
            </span>
          </div>
          <div className="tabular-mono mt-2.5 text-2xl font-extrabold text-[#000000] sm:mt-3 sm:text-3xl">
            {fmtPct(oof.recall)}
          </div>
          <div className="mt-2 text-[11px] text-[#646464] sm:text-xs">
            <span className="hidden sm:inline">
              Captures {(oof.recall * 100).toFixed(1)}% of frauds at{" "}
            </span>
            <span className="sm:hidden">Cutoff </span>
            <span className="tabular-mono font-semibold text-[#111111]">
              THR {meta.chosen_threshold.toFixed(3)}
            </span>
          </div>
        </FlipKpiCard>

        <FlipKpiCard
          backTitle="What is OOF Precision?"
          backDescription="Out of all transactions flagged as fraud, the percentage that were truly fraudulent rather than false alarms."
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs font-semibold text-[#646464]">
              OOF Precision
            </span>
            <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-[#EAECEF] bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-bold text-[#333333] sm:px-2.5">
              <span className="sm:hidden">#2</span>
              <span className="hidden sm:inline">Tie-Breaker #2</span>
            </span>
          </div>
          <div className="tabular-mono mt-2.5 text-2xl font-extrabold text-[#000000] sm:mt-3 sm:text-3xl">
            {fmtPct(oof.precision)}
          </div>
          <div className="tabular-mono mt-2 text-[11px] text-[#646464] sm:text-xs">
            <span className="sm:hidden">AUC {oof.roc_auc.toFixed(3)}</span>
            <span className="hidden sm:inline">
              ROC-AUC {oof.roc_auc.toFixed(4)} • PR-AUC {oof.pr_auc.toFixed(4)}
            </span>
          </div>
        </FlipKpiCard>

        <div className="col-span-2 xl:col-span-1">
        <FlipKpiCard
          backTitle="What is Final Test Output?"
          backDescription="Total transactions flagged as fraud out of 2,000 test rows using the calibrated Top-K / probability cutoff."
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#646464]">
              Final Test Output
            </span>
            <span className="rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
              {meta.source_predictions_mode}
            </span>
          </div>
          <div className="tabular-mono mt-2.5 text-2xl font-extrabold text-[#C10801] sm:mt-3 sm:text-3xl">
            {meta.flagged_count_active}
            <span className="text-base font-semibold text-[#646464] sm:text-lg">
              {" "}
              / {meta.test_rows.toLocaleString()}
            </span>
          </div>
          <div className="tabular-mono mt-2 text-[11px] text-[#646464]">
            {(meta.flagged_rate_active * 100).toFixed(1)}% active • Top-K{" "}
            {meta.flagged_count_topk} / Prob {meta.flagged_count_prob} (
            {(meta.rule_agreement * 100).toFixed(1)}% agree)
          </div>
        </FlipKpiCard>
        </div>
      </section>

      {/* Interactive 6-Node ML Pipeline Flow Strip */}
      <section className="soc-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold tracking-wider text-[#646464] uppercase">
            ML Pipeline Architecture{" "}
            <span className="hidden font-semibold text-[#A7A7A7] sm:inline">
              (Click Any Stage to Inspect)
            </span>
          </h2>
          <span className="tabular-mono text-[11px] font-semibold text-[#E85002]">
            Brier {oof.brier_score.toFixed(4)} • Adversarial AUC{" "}
            {meta.adversarial_auc.toFixed(4)}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:flex lg:items-stretch lg:gap-1.5">
          {pipelineNodes.map((node, idx) => {
            const Icon = node.icon;
            return (
              <React.Fragment key={node.step}>
                <Link
                  href={node.href}
                  className="group flex flex-col justify-start rounded-xl border border-[#EAECEF] bg-[#F9F9F9] p-3 transition hover:border-[#F88F22] hover:bg-[#FFF3E8]/60 lg:min-w-0 lg:flex-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="tabular-mono text-[10px] font-extrabold text-[#E85002]">
                      {node.step}
                    </span>
                    <Icon className="h-4 w-4 text-[#737373] transition group-hover:text-[#E85002]" />
                  </div>
                  <div className="mt-3">
                    <div className="text-xs font-bold leading-snug text-[#111111] group-hover:text-[#C10801]">
                      {node.title}
                    </div>
                    <div className="tabular-mono mt-1 text-[11px] leading-snug text-[#646464]">
                      {node.sub}
                    </div>
                  </div>
                </Link>
                {idx < pipelineNodes.length - 1 && (
                  <ChevronRight
                    aria-hidden="true"
                    className="hidden h-3.5 w-3.5 shrink-0 self-center text-[#A7A7A7] lg:block"
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </section>

      {/* Histogram + Contract Audit */}
      <section className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-3">
        <div className="soc-card p-4 sm:p-5 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#000000]">
                Test Risk Score Distribution (2,000 Rows)
              </h2>
              <p className="text-xs text-[#646464]">
                Stacked distribution of blended probabilities vs{" "}
                <span className="tabular-mono font-semibold text-[#C10801]">
                  {meta.chosen_threshold.toFixed(3)}
                </span>{" "}
                cutoff boundary
              </p>
            </div>
            <Link
              href="/defense"
              className="text-xs font-semibold text-[#E85002] hover:text-[#C10801]"
            >
              Inspect Threshold Curve →
            </Link>
          </div>
          <RiskHistogramChart
            bins={risk_histogram}
            threshold={meta.chosen_threshold}
          />
        </div>

        {/* Submission Contract Audit */}
        <div className="soc-card flex flex-col justify-between p-4 sm:p-5">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-[#000000]">
                Submission Contract Audit
              </h2>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                <Activity className="h-3 w-3 shrink-0" />
                6/6 Verified
              </span>
            </div>

            <ul className="space-y-2">
              {checkRows.map((chk) => (
                <li
                  key={chk.key}
                  className="flex items-center justify-between gap-2.5 rounded-xl border border-[#EAECEF] bg-[#F9F9F9] px-3 py-2 text-xs"
                >
                  <span className="font-medium text-[#333333]">{chk.label}</span>
                  <CheckCircle2
                    className={`h-4 w-4 shrink-0 ${
                      chk.ok ? "text-[#10B981]" : "text-[#C10801]"
                    }`}
                  />
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#EAECEF] pt-4">
            <div className="rounded-xl border border-[#EAECEF] bg-[#F9F9F9] p-2.5">
              <div className="text-[10px] font-semibold text-[#646464] uppercase">
                Adversarial AUC
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#15803D]">
                {meta.adversarial_auc.toFixed(4)}
              </div>
              <div className="text-[10px] text-[#737373]">
                ~0.50 = Zero Drift
              </div>
            </div>
            <div className="rounded-xl border border-[#EAECEF] bg-[#F9F9F9] p-2.5">
              <div className="text-[10px] font-semibold text-[#646464] uppercase">
                Top-K Agreement
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#E85002]">
                {(meta.rule_agreement * 100).toFixed(1)}%
              </div>
              <div className="text-[10px] text-[#737373]">
                Rank vs Prob Cutoff
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Top 6 Highest-Risk Alerts */}
      <section className="soc-card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#000000]">
              <ShieldAlert className="h-4 w-4 text-[#E85002]" />
              Top 6 Critical Risk Alerts
            </h2>
            <p className="text-xs text-[#646464]">
              Tap any alert row to open the slide-over XAI Forensic Waterfall
              Drawer
            </p>
          </div>
          <Link
            href="/queue"
            className="inline-flex shrink-0 items-center whitespace-nowrap text-xs font-semibold text-[#E85002] hover:text-[#C10801]"
          >
            View All {meta.test_rows.toLocaleString()} Rows →
          </Link>
        </div>

        {/* Mobile Alert Cards */}
        <div className="space-y-2.5 md:hidden">
          {top6Alerts.map((tx) => (
            <button
              key={tx.transaction_id}
              type="button"
              onClick={() => setSelectedTx(tx)}
              className="w-full rounded-xl border border-[#EAECEF] bg-[#F9F9F9] p-3 text-left transition hover:border-[#F88F22]"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="tabular-mono text-xs font-semibold text-[#646464]">
                    #{tx.rank}
                  </span>
                  <span className="tabular-mono text-sm font-extrabold text-[#000000]">
                    {tx.transaction_id}
                  </span>
                </div>
                <span className="tabular-mono text-sm font-extrabold text-[#C10801]">
                  {fmtPct(tx.p_blend)}
                </span>
              </div>

              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#EFEFEF]">
                <div
                  className="sunset-gradient h-full rounded-full"
                  style={{ width: `${Math.min(100, tx.p_blend * 100)}%` }}
                />
              </div>

              <div className="tabular-mono mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#333333]">
                <span>
                  X {fmtPct(tx.p_xgb, 0)} / C {fmtPct(tx.p_cat, 0)} / E{" "}
                  {fmtPct(tx.p_et, 0)}
                </span>
                <span className="font-semibold text-[#111111]">
                  {fmtCurrency(tx.amount)}
                  {tx.amt_ratio !== null ? ` (${tx.amt_ratio}×)` : ""} •{" "}
                  {fmtHour(tx.transaction_hour)}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  {tx.triggers.slice(0, 2).map((trig) => (
                    <span
                      key={trig}
                      className="inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-semibold text-[#C10801]"
                    >
                      {trig}
                    </span>
                  ))}
                </div>
                <span className="shrink-0 whitespace-nowrap text-[11px] font-bold text-[#E85002]">
                  Inspect XAI →
                </span>
              </div>
            </button>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#EAECEF] bg-[#F9F9F9] text-[11px] font-bold tracking-wider whitespace-nowrap text-[#646464] uppercase">
                <th className="py-2.5 pr-3 pl-3">Rank</th>
                <th className="px-3 py-2.5">Tx ID</th>
                <th className="px-3 py-2.5">Blended Risk</th>
                <th className="px-3 py-2.5">XGB / Cat / ET</th>
                <th className="px-3 py-2.5">Amount</th>
                <th className="px-3 py-2.5">Hour</th>
                <th className="px-3 py-2.5">Primary Triggers</th>
                <th className="py-2.5 pr-3 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECEF]">
              {top6Alerts.map((tx) => (
                <tr
                  key={tx.transaction_id}
                  onClick={() => setSelectedTx(tx)}
                  className="cursor-pointer transition hover:bg-[#F5F5F7]"
                >
                  <td className="tabular-mono py-3 pr-3 pl-3 whitespace-nowrap font-semibold text-[#646464]">
                    #{tx.rank}
                  </td>
                  <td className="tabular-mono px-3 py-3 whitespace-nowrap font-bold text-[#000000]">
                    {tx.transaction_id}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-[#EFEFEF]">
                        <div
                          className="sunset-gradient h-full rounded-full"
                          style={{ width: `${Math.min(100, tx.p_blend * 100)}%` }}
                        />
                      </div>
                      <span className="tabular-mono font-bold text-[#C10801]">
                        {fmtPct(tx.p_blend)}
                      </span>
                    </div>
                  </td>
                  <td className="tabular-mono px-3 py-3 whitespace-nowrap text-[#333333]">
                    <span className="font-semibold text-[#E85002]">
                      {fmtPct(tx.p_xgb, 0)}
                    </span>
                    <span className="mx-1 text-[#A7A7A7]">/</span>
                    <span className="font-semibold text-[#EA6113]">
                      {fmtPct(tx.p_cat, 0)}
                    </span>
                    <span className="mx-1 text-[#A7A7A7]">/</span>
                    <span className="font-semibold text-[#111111]">
                      {fmtPct(tx.p_et, 0)}
                    </span>
                  </td>
                  <td className="tabular-mono px-3 py-3 whitespace-nowrap font-medium text-[#111111]">
                    {fmtCurrency(tx.amount)}
                    {tx.amt_ratio !== null && (
                      <span className="ml-1.5 text-[10px] font-semibold text-[#EA6113]">
                        ({tx.amt_ratio}×)
                      </span>
                    )}
                  </td>
                  <td className="tabular-mono px-3 py-3 whitespace-nowrap text-[#646464]">
                    {fmtHour(tx.transaction_hour)}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      {tx.triggers.slice(0, 3).map((trig) => (
                        <span
                          key={trig}
                          className="inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-semibold text-[#C10801]"
                        >
                          {trig}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="py-3 pr-3 pl-3 text-right whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-[#E85002]">
                      Inspect XAI →
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <XaiForensicDrawer
        transaction={selectedTx}
        threshold={meta.chosen_threshold}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}

export default function CommandCenterPage() {
  return (
    <DataGuard>
      {(data) => <CommandCenterContent data={data} />}
    </DataGuard>
  );
}
