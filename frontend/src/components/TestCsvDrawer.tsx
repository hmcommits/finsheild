"use client";

import React, { useEffect, useMemo, useState } from "react";
import { FileSpreadsheet, Table2, FileCode2, X } from "lucide-react";
import { useSoc } from "./SocContext";
import { fetchRawTestCsvText } from "@/lib/api";
import {
  parseRawTestCsvText,
  serializeTransactionsToCsv,
  transactionsToParsedCsvRows,
} from "@/lib/format";

type DrawerViewMode = "table" | "raw";

export function TestCsvDrawer() {
  const { data, backendOnline, testCsvOpen, setTestCsvOpen } = useSoc();
  const [viewMode, setViewMode] = useState<DrawerViewMode>("table");
  const [liveCsvText, setLiveCsvText] = useState<string | null>(null);
  const [isFetchingLive, setIsFetchingLive] = useState(false);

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
        if (active) setIsFetchingLive(false);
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

        {/* Body placeholder ready for table & raw inspector */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] p-4 text-xs text-[#646464]">
            Loaded {allRows.length.toLocaleString()} rows ({rawCsvText.length.toLocaleString()} bytes) in{" "}
            <strong className="text-[#111111]">{viewMode}</strong> mode.
          </div>
        </div>
      </aside>
    </div>
  );
}
