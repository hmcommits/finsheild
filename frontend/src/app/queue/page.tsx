"use client";

import React, { useMemo, useState } from "react";
import { ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { DataGuard } from "@/components/DataGuard";
import { XaiForensicDrawer } from "@/components/XaiForensicDrawer";
import { fmtCurrency, fmtHour, fmtPct } from "@/lib/format";
import type { DashboardData, TestTransaction } from "@/lib/types";

type FilterMode =
  | "all"
  | "flagged"
  | "borderline"
  | "disagreement"
  | "safe";

type SortMode =
  | "highest_risk"
  | "lowest_risk"
  | "largest_amount"
  | "biggest_disagreement";

const PAGE_SIZE = 25;

function AuditQueueContent({ data }: { data: DashboardData }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [sortBy, setSortBy] = useState<SortMode>("highest_risk");
  const [page, setPage] = useState(1);
  const [selectedTx, setSelectedTx] = useState<TestTransaction | null>(null);

  const txs = data.test_transactions;

  const counts = useMemo(() => {
    let flagged = 0;
    let borderline = 0;
    let disagreement = 0;
    let safe = 0;
    for (const t of txs) {
      if (t.fraud === 1) flagged += 1;
      else safe += 1;
      if (t.p_blend >= 0.15 && t.p_blend <= 0.22) borderline += 1;
      if (t.model_gap > 0.1) disagreement += 1;
    }
    return {
      all: txs.length,
      flagged,
      borderline,
      disagreement,
      safe,
    };
  }, [txs]);

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toUpperCase();
    const list = txs.filter((t) => {
      if (q && !t.transaction_id.toUpperCase().includes(q)) return false;
      if (filter === "flagged" && t.fraud !== 1) return false;
      if (filter === "safe" && t.fraud !== 0) return false;
      if (filter === "borderline" && !(t.p_blend >= 0.15 && t.p_blend <= 0.22))
        return false;
      if (filter === "disagreement" && !(t.model_gap > 0.1)) return false;
      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case "highest_risk":
          return a.rank - b.rank;
        case "lowest_risk":
          return a.p_blend - b.p_blend;
        case "largest_amount":
          return (b.amount ?? 0) - (a.amount ?? 0);
        case "biggest_disagreement":
          return b.model_gap - a.model_gap;
      }
    });

    return list;
  }, [txs, search, filter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredAndSorted.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const filterPills: { key: FilterMode; label: string; count: number }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "flagged", label: "Flagged Fraud (1)", count: counts.flagged },
    { key: "borderline", label: "Borderline (0.15–0.22)", count: counts.borderline },
    {
      key: "disagreement",
      label: "Model Spread (Δ > 0.10)",
      count: counts.disagreement,
    },
    { key: "safe", label: "Cleared Safe (0)", count: counts.safe },
  ];

  const handleFilterChange = (next: FilterMode) => {
    setFilter(next);
    setPage(1);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header */}
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-[#000000] sm:text-2xl">
          2,000-Row Fraud Triage &amp; Audit Queue
        </h1>
        <p className="mt-1 text-xs text-[#646464] sm:text-sm">
          Search, filter, and inspect every scored transaction in{" "}
          <span className="tabular-mono font-mono font-semibold text-[#111111]">
            test.csv
          </span>
          . Click any row for its native TreeSHAP XAI waterfall.
        </p>
      </div>

      {/* Controls Bar */}
      <div className="soc-card space-y-3 p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full min-w-0 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#A7A7A7]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search transaction_id (e.g. ZD00811)..."
              className="tabular-mono w-full rounded-xl border border-[#E5E7EB] bg-[#F9F9F9] py-2 pr-3 pl-9 text-xs text-[#111111] placeholder-[#A7A7A7] focus:border-[#E85002] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-[#646464]" />
            <label htmlFor="queue-sort" className="shrink-0 text-xs font-medium text-[#646464]">
              Sort:
            </label>
            <select
              id="queue-sort"
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortMode);
                setPage(1);
              }}
              className="w-full rounded-xl border border-[#E5E7EB] bg-[#F9F9F9] px-3 py-1.5 text-xs font-medium text-[#111111] focus:border-[#E85002] focus:outline-none sm:w-auto"
            >
              <option value="highest_risk">Highest Risk</option>
              <option value="lowest_risk">Lowest Risk</option>
              <option value="largest_amount">Largest Amount</option>
              <option value="biggest_disagreement">
                Biggest Model Disagreement
              </option>
            </select>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex flex-wrap gap-1.5 sm:gap-2">
          {filterPills.map((pill) => {
            const active = filter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => handleFilterChange(pill.key)}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-semibold transition sm:gap-2 sm:px-3 sm:text-xs ${
                  active
                    ? "border-[#000000] bg-[#000000] text-white"
                    : "border-[#EAECEF] bg-[#F9F9F9] text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={`tabular-mono rounded-full px-1.5 py-0.5 text-[10px] ${
                    active
                      ? "bg-white/20 text-white"
                      : "bg-white text-[#333333] border border-[#EAECEF]"
                  }`}
                >
                  {pill.count.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Table / Mobile Cards */}
      <div className="soc-card overflow-hidden">
        {/* Mobile Card List */}
        <div className="divide-y divide-[#EAECEF] md:hidden">
          {pageRows.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-[#646464]">
              No transactions match the active filter and search query.
            </div>
          ) : (
            pageRows.map((tx) => {
              const isFraud = tx.fraud === 1;
              const borderline = tx.p_blend >= 0.14 && tx.p_blend <= 0.22;
              const barColor = isFraud
                ? borderline
                  ? "bg-[#F88F22]"
                  : "bg-[#E85002]"
                : borderline
                  ? "bg-[#F88F22]"
                  : "bg-[#10B981]";
              const textColor = isFraud
                ? "text-[#C10801]"
                : borderline
                  ? "text-[#EA6113]"
                  : "text-[#15803D]";
              return (
                <button
                  key={tx.transaction_id}
                  type="button"
                  onClick={() => setSelectedTx(tx)}
                  className="w-full px-4 py-3.5 text-left transition hover:bg-[#F5F5F7]"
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
                    {isFraud ? (
                      <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-0.5 text-[10px] font-bold text-[#C10801]">
                        FRAUD (1)
                      </span>
                    ) : (
                      <span className="tabular-mono inline-flex items-center whitespace-nowrap rounded-full border border-[#BBF7D0] bg-[#ECFDF5] px-2.5 py-0.5 text-[10px] font-bold text-[#15803D]">
                        SAFE (0)
                      </span>
                    )}
                  </div>

                  <div className="mt-2 flex items-center gap-2.5">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#EFEFEF]">
                      <div
                        className={`h-full rounded-full ${barColor}`}
                        style={{
                          width: `${Math.min(100, tx.p_blend * 100)}%`,
                        }}
                      />
                    </div>
                    <span className={`tabular-mono text-xs font-extrabold ${textColor}`}>
                      {fmtPct(tx.p_blend)}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="tabular-mono flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#FFE3B3] bg-[#FFF3E8] px-1.5 py-0.5 font-semibold text-[#C10801]">
                        X {fmtPct(tx.p_xgb, 0)}
                      </span>
                      <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#EAECEF] bg-[#F3F4F6] px-1.5 py-0.5 font-semibold text-[#111111]">
                        C {fmtPct(tx.p_cat, 0)}
                      </span>
                      <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-1.5 py-0.5 font-semibold text-[#15803D]">
                        E {fmtPct(tx.p_et, 0)}
                      </span>
                      {tx.model_gap > 0.1 && (
                        <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#FFE3B3] bg-[#FFF7EB] px-1 py-0.5 font-bold text-[#EA6113]">
                          Δ{fmtPct(tx.model_gap, 0)}
                        </span>
                      )}
                    </div>
                    <span className="tabular-mono text-[11px] font-semibold text-[#111111]">
                      {fmtCurrency(tx.amount)}
                      {tx.amt_ratio !== null ? ` (${tx.amt_ratio}×)` : ""} •{" "}
                      {fmtHour(tx.transaction_hour)}
                    </span>
                  </div>

                  {tx.triggers.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {tx.triggers.slice(0, 3).map((trig) => (
                        <span
                          key={trig}
                          className="inline-flex items-center whitespace-nowrap rounded-full border border-[#EAECEF] bg-[#F9F9F9] px-2 py-0.5 text-[10px] font-medium text-[#333333]"
                        >
                          {trig}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto md:block">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F9F9F9]">
              <tr className="border-b border-[#EAECEF] text-[11px] font-bold tracking-wider whitespace-nowrap text-[#646464] uppercase">
                <th className="py-3 pr-2 pl-4">Rank</th>
                <th className="px-2.5 py-3">Tx ID</th>
                <th className="px-2.5 py-3">Risk %</th>
                <th className="px-2.5 py-3">XGB / Cat / ET</th>
                <th className="px-2.5 py-3">Verdict</th>
                <th className="px-2.5 py-3">Amount</th>
                <th className="px-2.5 py-3">Hour</th>
                <th className="py-3 pr-4 pl-2.5">Triggers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAECEF]">
              {pageRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="py-10 text-center text-xs text-[#646464]"
                  >
                    No transactions match the active filter and search query.
                  </td>
                </tr>
              ) : (
                pageRows.map((tx) => {
                  const isFraud = tx.fraud === 1;
                  const borderline = tx.p_blend >= 0.14 && tx.p_blend <= 0.22;
                  const barColor = isFraud
                    ? borderline
                      ? "bg-[#F88F22]"
                      : "bg-[#E85002]"
                    : borderline
                      ? "bg-[#F88F22]"
                      : "bg-[#10B981]";
                  const textColor = isFraud
                    ? "text-[#C10801]"
                    : borderline
                      ? "text-[#EA6113]"
                      : "text-[#15803D]";

                  return (
                    <tr
                      key={tx.transaction_id}
                      onClick={() => setSelectedTx(tx)}
                      className="cursor-pointer transition hover:bg-[#F5F5F7]"
                    >
                      <td className="tabular-mono py-2.5 pr-3 pl-4 whitespace-nowrap font-semibold text-[#646464]">
                        #{tx.rank}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap font-bold text-[#000000]">
                        {tx.transaction_id}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="h-2 w-20 shrink-0 overflow-hidden rounded-full bg-[#EFEFEF]">
                            <div
                              className={`h-full rounded-full ${barColor}`}
                              style={{
                                width: `${Math.min(100, tx.p_blend * 100)}%`,
                              }}
                            />
                          </div>
                          <span className={`tabular-mono font-bold ${textColor}`}>
                            {fmtPct(tx.p_blend)}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="tabular-mono flex items-center gap-1 whitespace-nowrap text-[11px]">
                          <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#FFE3B3] bg-[#FFF3E8] px-1.5 py-0.5 font-semibold text-[#C10801]">
                            X {fmtPct(tx.p_xgb, 0)}
                          </span>
                          <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#EAECEF] bg-[#F3F4F6] px-1.5 py-0.5 font-semibold text-[#111111]">
                            C {fmtPct(tx.p_cat, 0)}
                          </span>
                          <span className="inline-flex items-center whitespace-nowrap rounded-md border border-[#BBF7D0] bg-[#ECFDF5] px-1.5 py-0.5 font-semibold text-[#15803D]">
                            E {fmtPct(tx.p_et, 0)}
                          </span>
                          {tx.model_gap > 0.1 && (
                            <span
                              title={`Model spread ${fmtPct(tx.model_gap)}`}
                              className="inline-flex items-center whitespace-nowrap rounded-md border border-[#FFE3B3] bg-[#FFF7EB] px-1.5 py-0.5 text-[10px] font-bold text-[#EA6113]"
                            >
                              Δ{fmtPct(tx.model_gap, 0)}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {isFraud ? (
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
                        {fmtCurrency(tx.amount)}
                        {tx.amt_ratio !== null && (
                          <span className="ml-1 text-[10px] text-[#646464]">
                            ({tx.amt_ratio}×)
                          </span>
                        )}
                      </td>
                      <td className="tabular-mono px-3 py-2.5 whitespace-nowrap text-[#646464]">
                        {fmtHour(tx.transaction_hour)}
                      </td>
                      <td className="py-2.5 pr-4 pl-3">
                        <div className="flex flex-wrap gap-1">
                          {tx.triggers.length === 0 ? (
                            <span className="text-[11px] text-[#A7A7A7]">—</span>
                          ) : (
                            tx.triggers.slice(0, 3).map((trig) => (
                              <span
                                key={trig}
                                className="inline-flex items-center whitespace-nowrap rounded-full border border-[#EAECEF] bg-[#F9F9F9] px-2 py-0.5 text-[10px] font-medium text-[#333333]"
                              >
                                {trig}
                              </span>
                            ))
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex flex-col items-center justify-between gap-2.5 border-t border-[#EAECEF] bg-[#F9F9F9] px-4 py-3 text-xs text-[#646464] sm:flex-row sm:gap-3">
          <div className="tabular-mono">
            Showing{" "}
            {filteredAndSorted.length === 0
              ? 0
              : (safePage - 1) * PAGE_SIZE + 1}
            –
            {Math.min(safePage * PAGE_SIZE, filteredAndSorted.length)} of{" "}
            {filteredAndSorted.length.toLocaleString()} matching rows
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-3 py-1 font-semibold text-[#111111] transition hover:bg-[#F3F4F6] disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="tabular-mono px-2 font-semibold text-[#111111]">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="inline-flex items-center gap-1 rounded-full border border-[#E5E7EB] bg-white px-3 py-1 font-semibold text-[#111111] transition hover:bg-[#F3F4F6] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <XaiForensicDrawer
        transaction={selectedTx}
        threshold={data.meta.chosen_threshold}
        onClose={() => setSelectedTx(null)}
      />
    </div>
  );
}

export default function AuditQueuePage() {
  return (
    <DataGuard>
      {(data) => <AuditQueueContent data={data} />}
    </DataGuard>
  );
}
