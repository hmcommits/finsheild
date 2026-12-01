"use client";

import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Play,
  UploadCloud,
  XCircle,
} from "lucide-react";
import { DataGuard } from "@/components/DataGuard";
import { scoreCsvFile } from "@/lib/api";
import { buildStressBatchCsv, fmtCurrency, fmtHour, fmtPct } from "@/lib/format";
import type { DashboardData, ScoreCsvResponse } from "@/lib/types";

function VerifyContent({ data }: { data: DashboardData }) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScoreCsvResponse | null>(null);

  const runScore = async (file: File) => {
    setLoading(true);
    setError(null);
    setFileName(file.name);
    try {
      const res = await scoreCsvFile(file);
      setResult(res);
    } catch (err: unknown) {
      setResult(null);
      setError(
        err instanceof Error ? err.message : "Failed to score uploaded CSV."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void runScore(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void runScore(file);
  };

  const handleStressBatch = () => {
    const csvStr = buildStressBatchCsv(data.test_transactions);
    const blob = new Blob([csvStr], { type: "text/csv;charset=utf-8;" });
    const file = new File([blob], "stress_batch_25.csv", { type: "text/csv" });
    void runScore(file);
  };

  const handleDownloadScoredCsv = () => {
    if (!result) return;
    const blob = new Blob([result.csv_content], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "predictions.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const checkCards = result
    ? [
        {
          key: "columns_ok",
          label: "Exact Columns (transaction_id, fraud)",
          ok: result.validation_checks.columns_ok,
        },
        {
          key: "row_count",
          label: `Row Count Parity (${result.summary.rows_scored.toLocaleString()} rows)`,
          ok: result.validation_checks.row_count,
        },
        {
          key: "zero_nulls_ok",
          label: "Zero Null / NaN Values",
          ok: result.validation_checks.zero_nulls_ok,
        },
        {
          key: "binary_only_ok",
          label: "Strict Binary Labels (0 / 1)",
          ok: result.validation_checks.binary_only_ok,
        },
        {
          key: "unique_ids_ok",
          label: "Unique Transaction IDs",
          ok: result.validation_checks.unique_ids_ok,
        },
        {
          key: "fraud_rate_sane",
          label: `Sane Flag Rate (${fmtPct(result.summary.flagged_rate)})`,
          ok: result.validation_checks.fraud_rate_sane,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-[#000000] sm:text-2xl">
            <FileCheck2 className="h-5 w-5 text-[#E85002]" />
            Live Batch CSV Scorer &amp; Submission Verifier
          </h1>
          <p className="mt-1 text-xs text-[#646464] sm:text-sm">
            Upload{" "}
            <span className="tabular-mono font-mono font-semibold text-[#111111]">
              test.csv
            </span>{" "}
            or any transaction CSV to{" "}
            <span className="tabular-mono font-mono font-semibold text-[#E85002]">
              POST /api/score-csv
            </span>{" "}
            for real-time ensemble scoring and contract verification.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleStressBatch}
          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#E85002] px-4 py-2.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#C10801] disabled:opacity-50 sm:w-auto sm:py-2"
        >
          <Play className="h-3.5 w-3.5" />
          Run Live Test on Sample 25-Row Stress Batch
        </button>
      </div>

      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`soc-card flex cursor-pointer flex-col items-center justify-center border-2 border-dashed px-6 py-10 text-center transition ${
          dragActive
            ? "border-[#E85002] bg-[#FFF3E8]"
            : "border-[#D1D5DB] bg-[#F9F9F9] hover:border-[#E85002] hover:bg-[#FFF3E8]/50"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="hidden"
        />
        <UploadCloud className="h-9 w-9 text-[#E85002]" />
        <p className="mt-3 text-sm font-bold text-[#000000]">
          {loading
            ? `Scoring ${fileName || "CSV"}...`
            : "Drop a transaction CSV here or click to browse"}
        </p>
        <p className="mt-1 text-xs text-[#646464]">
          Requires the 14{" "}
          <span className="tabular-mono font-mono font-semibold text-[#111111]">
            test.csv
          </span>{" "}
          columns (<span className="tabular-mono font-mono">transaction_id</span> + 13 raw
          features).
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-[#FBCFC2] bg-[#FFF1EC] p-4 text-xs text-[#C10801]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#C10801]" />
          <div>
            <div className="font-bold">CSV Scoring / Validation Error</div>
            <p className="mt-1 text-[#333333]">{error}</p>
          </div>
        </div>
      )}

      {/* Results */}
      {result && (
        <div className="space-y-6">
          {/* Summary KPIs + Download */}
          <div className="soc-card flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="grid flex-1 grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <div className="text-[11px] font-semibold text-[#646464] uppercase">
                  Rows Scored
                </div>
                <div className="tabular-mono mt-1 text-2xl font-extrabold text-[#000000]">
                  {result.summary.rows_scored.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-[#646464] uppercase">
                  Flagged Frauds
                </div>
                <div className="tabular-mono mt-1 text-2xl font-extrabold text-[#C10801]">
                  {result.summary.flagged_count.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-[#646464] uppercase">
                  Flag Rate
                </div>
                <div className="tabular-mono mt-1 text-2xl font-extrabold text-[#E85002]">
                  {fmtPct(result.summary.flagged_rate)}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold text-[#646464] uppercase">
                  Active Cutoff Rule
                </div>
                <div className="tabular-mono mt-1 text-xs font-bold text-[#111111]">
                  {result.summary.cutoff_rule}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadScoredCsv}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-4 py-2.5 text-xs font-bold text-[#15803D] transition hover:bg-[#D1FAE5] sm:w-auto"
            >
              <Download className="h-4 w-4" />
              Download Fresh Scored CSV
            </button>
          </div>

          {/* 6 Automated Contract Checks */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {checkCards.map((chk) => (
              <div
                key={chk.key}
                className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs ${
                  chk.ok
                    ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                    : "border-[#FBCFC2] bg-[#FFF1EC] text-[#C10801]"
                }`}
              >
                <span className="font-semibold">{chk.label}</span>
                {chk.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10B981]" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0 text-[#C10801]" />
                )}
              </div>
            ))}
          </div>

          {/* Top 50 Preview Table */}
          <div className="soc-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EAECEF] px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#000000]">
                <FileSpreadsheet className="h-4 w-4 text-[#E85002]" />
                Scored Preview (Top {result.preview_rows.length} Ranked Rows)
              </div>
              <span className="tabular-mono text-[11px] font-medium text-[#646464]">
                File: {fileName}
              </span>
            </div>

            {/* Mobile Preview Cards */}
            <div className="divide-y divide-[#EAECEF] md:hidden">
              {result.preview_rows.map((row) => (
                <div key={row.transaction_id} className="space-y-2 px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="tabular-mono text-xs text-[#646464]">
                        #{row.rank}
                      </span>
                      <span className="tabular-mono text-sm font-bold text-[#000000]">
                        {row.transaction_id}
                      </span>
                    </div>
                    {row.fraud === 1 ? (
                      <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-0.5 text-[10px] font-bold text-[#C10801]">
                        FRAUD (1) • {fmtPct(row.p_blend)}
                      </span>
                    ) : (
                      <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                        SAFE (0) • {fmtPct(row.p_blend)}
                      </span>
                    )}
                  </div>
                  <div className="tabular-mono flex items-center justify-between text-[11px] text-[#646464]">
                    <span>
                      X {fmtPct(row.p_xgb, 0)} / C {fmtPct(row.p_cat, 0)} / E{" "}
                      {fmtPct(row.p_et, 0)}
                    </span>
                    <span className="font-semibold text-[#111111]">
                      {fmtCurrency(row.amount)} • {fmtHour(row.transaction_hour)}
                    </span>
                  </div>
                  {row.triggers.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {row.triggers.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="inline-flex items-center whitespace-nowrap rounded-full border border-[#EAECEF] bg-[#F9F9F9] px-2 py-0.5 text-[10px] font-medium text-[#333333]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F9F9F9]">
                  <tr className="border-b border-[#EAECEF] text-[11px] font-bold tracking-wider whitespace-nowrap text-[#646464] uppercase">
                    <th className="py-2.5 pr-3 pl-4">Rank</th>
                    <th className="px-3 py-2.5">Tx ID</th>
                    <th className="px-3 py-2.5">Blended Risk</th>
                    <th className="px-3 py-2.5">XGB / Cat / ET</th>
                    <th className="px-3 py-2.5">Verdict</th>
                    <th className="px-3 py-2.5">Amount</th>
                    <th className="px-3 py-2.5">Hour</th>
                    <th className="py-2.5 pr-4 pl-3">Triggers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EAECEF]">
                  {result.preview_rows.map((row) => (
                    <tr key={row.transaction_id} className="hover:bg-[#F5F5F7]">
                      <td className="tabular-mono py-2.5 pr-3 pl-4 whitespace-nowrap text-[#646464]">
                        #{row.rank}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap font-bold text-[#000000]">
                        {row.transaction_id}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap font-bold text-[#111111]">
                        {fmtPct(row.p_blend)}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap text-[#646464]">
                        {fmtPct(row.p_xgb, 0)} / {fmtPct(row.p_cat, 0)} /{" "}
                        {fmtPct(row.p_et, 0)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {row.fraud === 1 ? (
                          <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-0.5 text-[10px] font-bold text-[#C10801]">
                            FRAUD (1)
                          </span>
                        ) : (
                          <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                            SAFE (0)
                          </span>
                        )}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap font-medium text-[#111111]">
                        {fmtCurrency(row.amount)}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap text-[#646464]">
                        {fmtHour(row.transaction_hour)}
                      </td>
                      <td className="py-2.5 pr-4 pl-3">
                        <div className="flex flex-wrap gap-1">
                          {row.triggers.slice(0, 3).map((t) => (
                            <span
                              key={t}
                              className="inline-flex items-center whitespace-nowrap rounded-full border border-[#EAECEF] bg-[#F9F9F9] px-2 py-0.5 text-[10px] font-medium text-[#333333]"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VerifyPage() {
  return (
    <DataGuard>
      {(data) => <VerifyContent data={data} />}
    </DataGuard>
  );
}
