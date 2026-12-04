"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  FileCode2,
  FileSpreadsheet,
  Search,
  Table2,
  X,
} from "lucide-react";
import { useSoc } from "./SocContext";
import { fetchRawTestCsvText } from "@/lib/api";
import {
  parseRawTestCsvText,
  serializeTransactionsToCsv,
  transactionsToParsedCsvRows,
} from "@/lib/format";

type DrawerViewMode = "table" | "raw";
type CsvFilterMode = "all" | "missing" | "night" | "device_intl";

export function TestCsvDrawer() {
  const { data, backendOnline, testCsvOpen, setTestCsvOpen } = useSoc();
  const [viewMode, setViewMode] = useState<DrawerViewMode>("table");
  const [liveCsvText, setLiveCsvText] = useState<string | null>(null);
  const [attemptedLive, setAttemptedLive] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<CsvFilterMode>("all");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!testCsvOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTestCsvOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [testCsvOpen, setTestCsvOpen]);

  useEffect(() => {
    if (!testCsvOpen || !backendOnline || liveCsvText !== null) return;
    let active = true;
    fetchRawTestCsvText()
      .then((text) => {
        if (active && text.trim().length > 0) {
          setLiveCsvText(text);
        }
      })
      .catch(() => {
        // Fallback seamlessly to serialized dashboard test_transactions
      })
      .finally(() => {
        if (active) setAttemptedLive(true);
      });
    return () => {
      active = false;
    };
  }, [testCsvOpen, backendOnline, liveCsvText]);

  const rawCsvText = useMemo(() => {
    if (liveCsvText) return liveCsvText;
    if (!data) return "";
    return serializeTransactionsToCsv(data.test_transactions);
  }, [liveCsvText, data]);

  const allRows = useMemo(() => {
    if (liveCsvText) return parseRawTestCsvText(liveCsvText);
    if (!data) return [];
    return transactionsToParsedCsvRows(data.test_transactions);
  }, [liveCsvText, data]);

  const stats = useMemo(() => {
    let missingCells = 0;
    let rowsWithMissing = 0;
    let nightRows = 0;
    let deviceIntlRows = 0;
    for (const r of allRows) {
      missingCells += r.missingCount;
      if (r.missingCount > 0) rowsWithMissing += 1;
      if (
        r.transaction_hour !== null &&
        (r.transaction_hour <= 4 || r.transaction_hour >= 23)
      ) {
        nightRows += 1;
      }
      if (r.new_device === 1 || r.international_transaction === 1) {
        deviceIntlRows += 1;
      }
    }
    return {
      totalRows: allRows.length,
      missingCells,
      rowsWithMissing,
      nightRows,
      deviceIntlRows,
    };
  }, [allRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toUpperCase();
    return allRows.filter((r) => {
      if (q) {
        const hit =
          r.transaction_id.toUpperCase().includes(q) ||
          r.transaction_type.toUpperCase().includes(q) ||
          (r.device_type || "MISSING").toUpperCase().includes(q);
        if (!hit) return false;
      }
      if (filterMode === "missing" && r.missingCount === 0) return false;
      if (
        filterMode === "night" &&
        !(
          r.transaction_hour !== null &&
          (r.transaction_hour <= 4 || r.transaction_hour >= 23)
        )
      ) {
        return false;
      }
      if (
        filterMode === "device_intl" &&
        r.new_device !== 1 &&
        r.international_transaction !== 1
      ) {
        return false;
      }
      return true;
    });
  }, [allRows, search, filterMode]);

  const isFetchingLive =
    testCsvOpen && backendOnline && !liveCsvText && !attemptedLive;
  const isLiveSource = Boolean(liveCsvText);

  if (!testCsvOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/35 backdrop-blur-xs">
      <div
        className="fixed inset-0"
        onClick={() => setTestCsvOpen(false)}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-full max-w-5xl flex-col border-l border-[#D4D4D8] bg-[#FFFFFF] shadow-2xl">
        {/* Top Hero Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D4D4D8] bg-[#F9F9F9] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#000000] via-[#C10801] to-[#E85002] text-white shadow-sm">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-sm font-extrabold text-[#000000] sm:text-base">
                  Raw Input Dataset — test.csv
                </h2>
                <span className="tabular-mono rounded-full border border-[#FFE3B3] bg-[#FFF3E8] px-2.5 py-0.5 text-[10px] font-bold text-[#E85002]">
                  {allRows.length.toLocaleString()} rows × 14 cols
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    isLiveSource
                      ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                      : "border-[#D4D4D8] bg-white text-[#646464]"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isLiveSource ? "bg-[#10B981]" : "bg-[#F88F22]"
                    }`}
                  />
                  {isFetchingLive
                    ? "Syncing test.csv..."
                    : isLiveSource
                      ? "Live data/test.csv"
                      : "Static Artifact Mirror"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-[#646464]">
                Unlabeled evaluation transactions fed into XGBoost + CatBoost + ExtraTrees
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Segmented Mode Switch */}
            <div className="inline-flex rounded-full border border-[#D4D4D8] bg-white p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex select-none items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "table"
                    ? "bg-[#000000] text-white shadow-xs"
                    : "text-[#646464] hover:text-[#111111]"
                }`}
              >
                <Table2 className="h-3.5 w-3.5" />
                Table
              </button>
              <button
                type="button"
                onClick={() => setViewMode("raw")}
                className={`inline-flex select-none items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                  viewMode === "raw"
                    ? "bg-[#000000] text-white shadow-xs"
                    : "text-[#646464] hover:text-[#111111]"
                }`}
              >
                <FileCode2 className="h-3.5 w-3.5" />
                Raw CSV
              </button>
            </div>

            <button
              type="button"
              onClick={() => setTestCsvOpen(false)}
              className="select-none rounded-xl border border-[#D4D4D8] bg-white p-2 text-[#646464] transition hover:bg-[#F3F4F6] hover:text-[#000000]"
              aria-label="Close test.csv viewer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Telemetry Summary & Filter Controls */}
        <div className="space-y-3 border-b border-[#D4D4D8] bg-white px-4 py-3 sm:px-6">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-2">
              <div className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
                Test Rows
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#000000]">
                {stats.totalRows.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-2">
              <div className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
                Missing MCAR Cells
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#EA6113]">
                {stats.missingCells.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-2">
              <div className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
                Midnight (23–04h)
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#C10801]">
                {stats.nightRows.toLocaleString()}
              </div>
            </div>
            <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-2">
              <div className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
                New Dev / Intl
              </div>
              <div className="tabular-mono mt-0.5 text-sm font-extrabold text-[#111111]">
                {stats.deviceIntlRows.toLocaleString()}
              </div>
            </div>
          </div>

          {viewMode === "table" && (
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative w-full sm:max-w-xs">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#A7A7A7]" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search ID, channel, or device..."
                  className="tabular-mono w-full rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] py-1.5 pr-3 pl-8 text-xs text-[#111111] placeholder-[#A7A7A7] focus:border-[#E85002] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: "all" as const, label: "All", count: stats.totalRows },
                  {
                    key: "missing" as const,
                    label: "MCAR Nulls",
                    count: stats.rowsWithMissing,
                  },
                  {
                    key: "night" as const,
                    label: "Midnight",
                    count: stats.nightRows,
                  },
                  {
                    key: "device_intl" as const,
                    label: "New Dev / Intl",
                    count: stats.deviceIntlRows,
                  },
                ].map((chip) => {
                  const active = filterMode === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => {
                        setFilterMode(chip.key);
                        setPage(1);
                      }}
                      className={`inline-flex select-none items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                        active
                          ? "border-[#000000] bg-[#000000] text-white"
                          : "border-[#D4D4D8] bg-[#F9F9F9] text-[#646464] hover:text-[#111111]"
                      }`}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={`tabular-mono rounded-full px-1.5 py-0.5 text-[10px] ${
                          active
                            ? "bg-white/20 text-white"
                            : "border border-[#D4D4D8] bg-white text-[#333333]"
                        }`}
                      >
                        {chip.count.toLocaleString()}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] p-4 text-xs text-[#646464]">
            Showing page {page} — {filteredRows.length.toLocaleString()} matching rows ({rawCsvText.length.toLocaleString()} bytes) in{" "}
            <strong className="text-[#111111]">{viewMode}</strong> mode.
          </div>
        </div>
      </aside>
    </div>
  );
}
