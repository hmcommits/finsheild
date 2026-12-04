"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileSpreadsheet,
  FlaskConical,
  Play,
  Search,
  Table2,
  X,
} from "lucide-react";
import { useSoc } from "./SocContext";
import { fetchRawTestCsvText, getDownloadTestCsvUrl } from "@/lib/api";
import {
  fmtCurrency,
  fmtHour,
  parseRawTestCsvText,
  serializeTransactionsToCsv,
  transactionsToParsedCsvRows,
} from "@/lib/format";

type DrawerViewMode = "table" | "raw";
type CsvFilterMode = "all" | "missing" | "night" | "device_intl";
const CSV_PAGE_SIZE = 50;

export function TestCsvDrawer() {
  const router = useRouter();
  const {
    data,
    backendOnline,
    testCsvOpen,
    setTestCsvOpen,
    runSampleBatch,
    isBatchScoring,
  } = useSoc();
  const [viewMode, setViewMode] = useState<DrawerViewMode>("table");
  const [liveCsvText, setLiveCsvText] = useState<string | null>(null);
  const [attemptedLive, setAttemptedLive] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<CsvFilterMode>("all");
  const [page, setPage] = useState(1);
  const [copied, setCopied] = useState(false);
  const [showAllRawLines, setShowAllRawLines] = useState(false);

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

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / CSV_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = useMemo(
    () =>
      filteredRows.slice(
        (safePage - 1) * CSV_PAGE_SIZE,
        safePage * CSV_PAGE_SIZE
      ),
    [filteredRows, safePage]
  );

  const inspectInSandbox = (txId: string) => {
    setTestCsvOpen(false);
    router.push(`/sandbox?tx=${encodeURIComponent(txId)}`);
  };

  const rawLines = useMemo(
    () => (rawCsvText ? rawCsvText.replace(/\r\n/g, "\n").split("\n") : []),
    [rawCsvText]
  );

  const visibleRawLines = showAllRawLines ? rawLines : rawLines.slice(0, 251);

  const handleCopyCsv = async () => {
    if (!rawCsvText) return;
    try {
      await navigator.clipboard.writeText(rawCsvText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures when permission denied
    }
  };

  const handleDownloadOfflineCsv = () => {
    if (!rawCsvText) return;
    const blob = new Blob([rawCsvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "test.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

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
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6">
          {allRows.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-[#D4D4D8] bg-[#F9F9F9] p-5">
              <div className="h-4 w-48 animate-pulse rounded bg-[#EAECEF]" />
              <div className="h-24 w-full animate-pulse rounded-xl bg-[#EAECEF]" />
              <div className="h-24 w-full animate-pulse rounded-xl bg-[#EAECEF]" />
            </div>
          ) : viewMode === "table" ? (
            <div className="overflow-hidden rounded-2xl border border-[#D4D4D8] bg-white">
              {/* Mobile Cards (<768px) */}
              <div className="divide-y divide-[#EAECEF] md:hidden">
                {pageRows.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-[#646464]">
                    No rows in test.csv match your filter.
                  </div>
                ) : (
                  pageRows.map((row) => {
                    const isNight =
                      row.transaction_hour !== null &&
                      (row.transaction_hour <= 4 || row.transaction_hour >= 23);
                    return (
                      <button
                        key={`${row.rowIndex}-${row.transaction_id}`}
                        type="button"
                        onClick={() => inspectInSandbox(row.transaction_id)}
                        className="w-full px-3.5 py-3 text-left transition hover:bg-[#FFF3E8]/50"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="tabular-mono text-[11px] font-semibold text-[#737373]">
                              #{row.rowIndex}
                            </span>
                            <span className="tabular-mono text-sm font-extrabold text-[#000000]">
                              {row.transaction_id}
                            </span>
                          </div>
                          <span className="tabular-mono text-xs font-extrabold text-[#111111]">
                            {fmtCurrency(row.amount)}
                          </span>
                        </div>

                        <div className="tabular-mono mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#646464]">
                          <span>
                            Channel:{" "}
                            <strong className="text-[#111111]">
                              {row.transaction_type}
                            </strong>
                          </span>
                          <span>
                            Device:{" "}
                            <strong
                              className={
                                row.device_type ? "text-[#111111]" : "text-[#EA6113]"
                              }
                            >
                              {row.device_type || "Missing"}
                            </strong>
                          </span>
                          <span className={isNight ? "font-bold text-[#C10801]" : ""}>
                            {fmtHour(row.transaction_hour)}
                          </span>
                        </div>

                        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                          <div className="tabular-mono flex flex-wrap gap-1 text-[10px]">
                            <span className="rounded-full border border-[#D4D4D8] bg-[#F9F9F9] px-2 py-0.5 font-semibold text-[#333333]">
                              Loc {row.location_risk ?? "Null"} / Merch{" "}
                              {row.merchant_risk ?? "Null"}
                            </span>
                            {row.new_device === 1 && (
                              <span className="rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2 py-0.5 font-bold text-[#C10801]">
                                New Dev
                              </span>
                            )}
                            {row.missingCount > 0 && (
                              <span className="rounded-full border border-[#FFE3B3] bg-[#FFF7EB] px-2 py-0.5 font-bold text-[#EA6113]">
                                {row.missingCount} Null
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E85002]">
                            <FlaskConical className="h-3 w-3" />
                            Simulate
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Desktop Table (>=768px) */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-[#F9F9F9]">
                    <tr className="border-b border-[#D4D4D8] text-[10px] font-bold tracking-wider whitespace-nowrap text-[#646464] uppercase">
                      <th className="py-2.5 pr-2 pl-3.5">#</th>
                      <th className="px-2.5 py-2.5">Tx ID</th>
                      <th className="px-2.5 py-2.5">Amount</th>
                      <th className="px-2.5 py-2.5">Avg Spend</th>
                      <th className="px-2.5 py-2.5">Hour</th>
                      <th className="px-2.5 py-2.5">Channel</th>
                      <th className="px-2.5 py-2.5">Device</th>
                      <th className="px-2.5 py-2.5">New Dev</th>
                      <th className="px-2.5 py-2.5">Failed</th>
                      <th className="px-2.5 py-2.5">Loc Risk</th>
                      <th className="px-2.5 py-2.5">Merch Risk</th>
                      <th className="px-2.5 py-2.5">Acct Age</th>
                      <th className="px-2.5 py-2.5">Prior Tx</th>
                      <th className="px-2.5 py-2.5">1h Vel</th>
                      <th className="px-2.5 py-2.5">Intl</th>
                      <th className="py-2.5 pr-3.5 pl-2.5 text-right">Sandbox</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAECEF]">
                    {pageRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={16}
                          className="py-10 text-center text-xs text-[#646464]"
                        >
                          No rows in test.csv match your filter.
                        </td>
                      </tr>
                    ) : (
                      pageRows.map((row) => {
                        const isNight =
                          row.transaction_hour !== null &&
                          (row.transaction_hour <= 4 ||
                            row.transaction_hour >= 23);
                        return (
                          <tr
                            key={`${row.rowIndex}-${row.transaction_id}`}
                            onClick={() => inspectInSandbox(row.transaction_id)}
                            className="cursor-pointer transition hover:bg-[#FFF3E8]/45"
                          >
                            <td className="tabular-mono py-2 pr-2 pl-3.5 whitespace-nowrap text-[#737373]">
                              {row.rowIndex}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap font-bold text-[#000000]">
                              {row.transaction_id}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap font-semibold text-[#111111]">
                              {fmtCurrency(row.amount)}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap">
                              {row.average_transaction_amount !== null ? (
                                <span className="text-[#333333]">
                                  {fmtCurrency(row.average_transaction_amount)}
                                </span>
                              ) : (
                                <span className="rounded bg-[#FFF7EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#EA6113]">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td
                              className={`tabular-mono px-2.5 py-2 whitespace-nowrap ${
                                isNight
                                  ? "font-bold text-[#C10801]"
                                  : "text-[#333333]"
                              }`}
                            >
                              {fmtHour(row.transaction_hour)}
                            </td>
                            <td className="px-2.5 py-2 whitespace-nowrap text-[#333333]">
                              {row.transaction_type}
                            </td>
                            <td className="px-2.5 py-2 whitespace-nowrap">
                              {row.device_type ? (
                                <span className="text-[#333333]">
                                  {row.device_type}
                                </span>
                              ) : (
                                <span className="rounded bg-[#FFF7EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#EA6113]">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap">
                              {row.new_device === 1 ? (
                                <span className="rounded-full bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-bold text-[#C10801]">
                                  1
                                </span>
                              ) : (
                                <span className="text-[#737373]">0</span>
                              )}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap text-[#333333]">
                              {row.failed_attempts}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap">
                              {row.location_risk !== null ? (
                                <span
                                  className={
                                    row.location_risk >= 75
                                      ? "font-bold text-[#C10801]"
                                      : "text-[#333333]"
                                  }
                                >
                                  {row.location_risk}
                                </span>
                              ) : (
                                <span className="rounded bg-[#FFF7EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#EA6113]">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap">
                              {row.merchant_risk !== null ? (
                                <span
                                  className={
                                    row.merchant_risk >= 75
                                      ? "font-bold text-[#C10801]"
                                      : "text-[#333333]"
                                  }
                                >
                                  {row.merchant_risk}
                                </span>
                              ) : (
                                <span className="rounded bg-[#FFF7EB] px-1.5 py-0.5 text-[10px] font-semibold text-[#EA6113]">
                                  Missing
                                </span>
                              )}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap text-[#646464]">
                              {row.account_age_days.toLocaleString()}d
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap text-[#646464]">
                              {row.previous_transactions.toLocaleString()}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap text-[#333333]">
                              {row.transactions_last_1h}
                            </td>
                            <td className="tabular-mono px-2.5 py-2 whitespace-nowrap">
                              {row.international_transaction === 1 ? (
                                <span className="rounded-full bg-[#FFF1EC] px-2 py-0.5 text-[10px] font-bold text-[#C10801]">
                                  1
                                </span>
                              ) : (
                                <span className="text-[#737373]">0</span>
                              )}
                            </td>
                            <td className="py-2 pr-3.5 pl-2.5 text-right whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E85002]">
                                <FlaskConical className="h-3 w-3" />
                                Simulate
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="flex flex-col items-center justify-between gap-2.5 border-t border-[#D4D4D8] bg-[#F9F9F9] px-4 py-3 text-xs text-[#646464] sm:flex-row">
                <div className="tabular-mono">
                  Showing{" "}
                  {filteredRows.length === 0
                    ? 0
                    : (safePage - 1) * CSV_PAGE_SIZE + 1}
                  –
                  {Math.min(safePage * CSV_PAGE_SIZE, filteredRows.length)} of{" "}
                  {filteredRows.length.toLocaleString()} rows
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex select-none items-center gap-1 rounded-full border border-[#D4D4D8] bg-white px-3 py-1 font-semibold text-[#111111] transition hover:bg-[#F3F4F6] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <span className="tabular-mono px-2 font-semibold text-[#111111]">
                    Page {safePage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="inline-flex select-none items-center gap-1 rounded-full border border-[#D4D4D8] bg-white px-3 py-1 font-semibold text-[#111111] transition hover:bg-[#F3F4F6] disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-[#2A2A2A] bg-[#141414] text-white shadow-lg">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2A2A] bg-[#1C1C1E] px-4 py-2.5 text-xs">
                <div className="tabular-mono flex items-center gap-2 text-[#D1D5DB]">
                  <FileCode2 className="h-4 w-4 text-[#F88F22]" />
                  <span>
                    Showing {visibleRawLines.length.toLocaleString()} of{" "}
                    {rawLines.length.toLocaleString()} lines
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {rawLines.length > 251 && (
                    <button
                      type="button"
                      onClick={() => setShowAllRawLines((prev) => !prev)}
                      className="select-none rounded-full border border-[#3F3F46] bg-[#27272A] px-3 py-1 text-[11px] font-semibold text-[#E5E7EB] transition hover:border-[#F88F22] hover:text-white"
                    >
                      {showAllRawLines
                        ? "Collapse to 250 Lines"
                        : `Load All ${rawLines.length.toLocaleString()} Lines`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleCopyCsv()}
                    className="inline-flex select-none items-center gap-1.5 rounded-full bg-[#E85002] px-3 py-1 text-[11px] font-semibold text-white transition hover:bg-[#C10801]"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Copied!
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Full CSV
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="max-h-[55vh] overflow-auto p-3 font-mono text-[11px] leading-5">
                {visibleRawLines.map((line, idx) => (
                  <div
                    key={`${idx}-${line.slice(0, 12)}`}
                    className={`flex gap-3 whitespace-pre ${
                      idx === 0
                        ? "border-b border-[#2A2A2A] pb-1.5 font-bold text-[#F88F22]"
                        : "text-[#E5E7EB] hover:bg-white/5"
                    }`}
                  >
                    <span className="tabular-mono w-10 shrink-0 text-right text-[#737373] select-none">
                      {idx + 1}
                    </span>
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer Action Bar */}
        <div className="flex flex-col gap-2.5 border-t border-[#D4D4D8] bg-[#F9F9F9] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="text-[11px] text-[#646464]">
            Click any row above to simulate &amp; perturb it inside the Live Sandbox.
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {isLiveSource ? (
              <a
                href={getDownloadTestCsvUrl()}
                download="test.csv"
                className="inline-flex select-none items-center justify-center gap-1.5 rounded-full border border-[#D4D4D8] bg-white px-4 py-2 text-xs font-semibold text-[#111111] transition hover:border-[#000000]"
              >
                <Download className="h-3.5 w-3.5" />
                Download test.csv
              </a>
            ) : (
              <button
                type="button"
                onClick={handleDownloadOfflineCsv}
                className="inline-flex select-none items-center justify-center gap-1.5 rounded-full border border-[#D4D4D8] bg-white px-4 py-2 text-xs font-semibold text-[#111111] transition hover:border-[#000000]"
              >
                <Download className="h-3.5 w-3.5" />
                Download test.csv
              </button>
            )}
            <button
              type="button"
              disabled={isBatchScoring}
              onClick={() => {
                setTestCsvOpen(false);
                runSampleBatch(true);
              }}
              className="inline-flex select-none items-center justify-center gap-1.5 rounded-full bg-[#E85002] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#C10801] disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Run 25-Row Sample Batch →
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
