"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FlaskConical,
  LayoutDashboard,
  ListFilter,
  Loader2,
  Menu,
  Play,
  ShieldCheck,
  X,
} from "lucide-react";
import { useSoc } from "./SocContext";
import { CopilotDrawer } from "./CopilotDrawer";
import { TestCsvDrawer } from "./TestCsvDrawer";
import { BrandLogo } from "./BrandLogo";
import { getDownloadPredictionsUrl } from "@/lib/api";

const NAV_ITEMS = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/queue", label: "Audit Queue", icon: ListFilter, badge: "2,000" },
  { href: "/sandbox", label: "Live Sandbox", icon: FlaskConical },
  { href: "/defense", label: "Model Defense", icon: ShieldCheck },
  { href: "/verify", label: "Verify & Export", icon: FileCheck2 },
];

export function SocShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const {
    data,
    health,
    backendOnline,
    healthChecked,
    copilotOpen,
    openCopilot,
    testCsvOpen,
    setTestCsvOpen,
    runSampleBatch,
    isBatchScoring,
    batchEntries,
  } = useSoc();
  const hasCompletedBatch = batchEntries.some((b) => b.status === "completed");
  const currentNav =
    NAV_ITEMS.find((item) => item.href === pathname) ?? NAV_ITEMS[0];

  const activeNav = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Brand */}
        <Link href="/" className="mb-6 block select-none px-2 pt-1">
          <div className="flex items-center gap-2.5">
            <BrandLogo size="md" className="shadow-md shadow-[#E85002]/15" />
            <div
              className="text-lg leading-none tracking-wider text-[#000000]"
              style={{ fontFamily: "var(--font-righteous), sans-serif" }}
            >
              FINSHEILD
            </div>
          </div>
          <div className="mt-1.5 pl-0.5 text-[10px] font-bold tracking-[0.12em] text-[#E85002] uppercase">
            Fraud Intelligence Platform
          </div>
        </Link>

        {/* Navigation Links */}
        <nav className="space-y-1.5" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileNavOpen(false)}
                className={`flex select-none items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                  active
                    ? "bg-[#000000] text-white shadow-sm"
                    : "text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`h-4 w-4 ${
                      active ? "text-[#F88F22]" : "text-[#737373]"
                    }`}
                  />
                  {item.label}
                </span>
                {item.badge && (
                  <span
                    className={`tabular-mono rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                      active
                        ? "bg-white/15 text-white"
                        : "border border-[#D4D4D8] bg-[#F9F9F9] text-[#333333]"
                    }`}
                  >
                    {data ? data.meta.test_rows.toLocaleString() : item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2">
        {/* Mobile/Tablet Quick Action Stack inside Drawer */}
        <div className="grid grid-cols-2 gap-2 lg:hidden">
          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              setTestCsvOpen(true);
            }}
            className="flex select-none items-center justify-center gap-1.5 rounded-xl border border-[#D4D4D8] bg-white px-3 py-2 text-xs font-semibold text-[#111111] transition hover:border-[#000000]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#E85002]" />
            test.csv
          </button>
          <button
            type="button"
            disabled={isBatchScoring || !data}
            onClick={() => {
              setMobileNavOpen(false);
              runSampleBatch(true);
            }}
            className="flex select-none items-center justify-center gap-1.5 rounded-xl border border-[#FFE3B3] bg-[#FFF3E8] px-3 py-2 text-xs font-semibold text-[#C10801] transition hover:bg-[#FFE3B3]/80 disabled:opacity-50"
          >
            {isBatchScoring ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#E85002]" />
            ) : (
              <Play className="h-3.5 w-3.5 fill-[#E85002] text-[#E85002]" />
            )}
            25-Row
          </button>
        </div>

        <a
          href={getDownloadPredictionsUrl()}
          download="predictions.csv"
          onClick={() => setMobileNavOpen(false)}
          className="flex w-full select-none items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#E85002] to-[#C10801] px-4 py-2.5 text-xs font-semibold text-white shadow-xs transition hover:brightness-110 lg:hidden"
        >
          <Download className="h-3.5 w-3.5" />
          Export CSV
        </a>

        {/* Model Signature Footer */}
        <div className="rounded-2xl border border-[#D4D4D8] bg-[#F9F9F9] p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
            Active Model
          </span>
          <span className="tabular-mono rounded-full border border-[#FFE3B3] bg-[#FFF3E8] px-2 py-0.5 text-[10px] font-bold text-[#E85002]">
            XGB + Cat + ET
          </span>
        </div>
        {data && (
          <div className="tabular-mono mt-1.5 text-[10px] font-medium text-[#646464]">
            {data.meta.ensemble_label}
          </div>
        )}
        <div className="mt-2.5 space-y-1.5 text-[11px] text-[#646464]">
          <div className="flex justify-between">
            <span>OOF F1 Score</span>
            <span className="tabular-mono font-bold text-[#000000]">
              {data ? data.meta.oof_metrics.f1.toFixed(4) : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Threshold</span>
            <span className="tabular-mono font-bold text-[#E85002]">
              {data ? data.meta.chosen_threshold.toFixed(3) : "—"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Synced Flags</span>
            <span className="tabular-mono font-bold text-[#15803D]">
              {data
                ? `${data.meta.flagged_count_active} / ${data.meta.test_rows.toLocaleString()}`
                : "—"}
            </span>
          </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="soc-ambient-bg min-h-screen overflow-x-clip text-[#111111]">
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#D4D4D8] bg-[#FFFFFF] lg:block">
        {activeNav}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[85vw] overflow-y-auto border-r border-[#D4D4D8] bg-[#FFFFFF]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3.5 right-3.5 select-none rounded-lg p-1.5 text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
              aria-label="Close navigation"
            >
              <X className="h-4 w-4" />
            </button>
            {activeNav}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 border-b border-[#D4D4D8] bg-[#FFFFFF]/95 backdrop-blur-md">
          <div className="relative flex h-16 items-center justify-between px-4 sm:px-6 lg:h-15">
            {/* Desktop Left: Active Section & Ensemble Telemetry */}
            <div className="hidden items-center gap-3 lg:flex">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] text-[#E85002]">
                <currentNav.icon className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-bold text-[#000000]">
                  {currentNav.label}
                </span>
                {data && (
                  <span className="tabular-mono rounded-full border border-[#D4D4D8] bg-[#F9F9F9] px-2.5 py-0.5 text-[11px] font-semibold text-[#646464]">
                    THR {data.meta.chosen_threshold.toFixed(3)} •{" "}
                    {data.meta.flagged_count_active}/{data.meta.test_rows.toLocaleString()} flagged
                  </span>
                )}
              </div>
            </div>

            {/* Mobile & Tablet Left: Menu Trigger + Brand */}
            <div className="flex items-center gap-2 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="-ml-2 inline-flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-xl text-[#111111] transition hover:bg-[#F3F4F6]"
                aria-label="Open menu"
              >
                <Menu className="h-6 w-6" />
              </button>

              <Link
                href="/"
                className="absolute left-1/2 flex -translate-x-1/2 flex-col items-center select-none sm:static sm:translate-x-0 sm:items-start"
              >
                <div className="flex items-center gap-1.5 sm:gap-2">
                  <BrandLogo size="sm" />
                  <span
                    className="text-[16px] leading-none tracking-wider text-[#000000] sm:text-[17px]"
                    style={{ fontFamily: "var(--font-righteous), sans-serif" }}
                  >
                    FINSHEILD
                  </span>
                </div>
                <span className="mt-0.5 text-[8px] leading-none font-bold tracking-[0.09em] whitespace-nowrap text-[#E85002] uppercase sm:text-[9px]">
                  Fraud Intelligence Platform
                </span>
              </Link>
            </div>

            {/* Right Controls */}
            <div className="flex shrink-0 items-center gap-2">
              {healthChecked && (
                <div
                  title={
                    backendOnline
                      ? `Backend API Online (${health?.llm_provider || "ready"})`
                      : "Backend API Offline — live sandbox & CSV scoring unavailable"
                  }
                  className={`hidden h-8 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold xl:inline-flex ${
                    backendOnline
                      ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                      : "border-[#FFE3B3] bg-[#FFF7EB] text-[#EA6113]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      backendOnline ? "bg-[#10B981]" : "bg-[#F88F22]"
                    }`}
                  />
                  {backendOnline
                    ? `Live API · ${health?.llm_provider || "ready"}`
                    : "API Offline"}
                </div>
              )}

              {/* Tablet/Desktop Fintech Action Dock */}
              <div className="soc-action-dock hidden items-center gap-1.5 rounded-full p-1 sm:inline-flex">
                <button
                  type="button"
                  onClick={() => setTestCsvOpen(true)}
                  aria-expanded={testCsvOpen}
                  title="Inspect 2,000 raw input transactions (test.csv)"
                  className={`inline-flex h-8 select-none items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-semibold shadow-2xs transition ${
                    testCsvOpen
                      ? "border-[#E85002] bg-[#FFF3E8] text-[#C10801]"
                      : "border-[#D4D4D8] bg-white text-[#111111] hover:border-[#000000] hover:bg-[#F3F4F6]"
                  }`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-[#E85002]" />
                  <span>View test.csv</span>
                  {data && (
                    <span className="tabular-mono hidden rounded-full bg-[#F3F4F6] px-1.5 py-0.5 text-[10px] font-bold text-[#646464] md:inline">
                      {data.meta.test_rows.toLocaleString()}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isBatchScoring || !data}
                  onClick={() => runSampleBatch(true)}
                  title="Score the 25-row stress batch against POST /api/score-csv"
                  className="inline-flex h-8 select-none items-center gap-1.5 whitespace-nowrap rounded-full bg-[#141414] px-3 text-xs font-semibold text-white shadow-2xs transition hover:bg-[#000000] active:scale-[0.98] disabled:opacity-50"
                >
                  {isBatchScoring ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F88F22]" />
                  ) : (
                    <Play className="h-3.5 w-3.5 fill-[#F88F22] text-[#F88F22]" />
                  )}
                  <span>
                    {isBatchScoring
                      ? "Scoring 25..."
                      : hasCompletedBatch && pathname === "/verify"
                        ? "Re-run 25-Row Batch"
                        : "Run 25-Row Batch"}
                  </span>
                </button>

                <a
                  href={getDownloadPredictionsUrl()}
                  download="predictions.csv"
                  title="Download validated predictions.csv (2,000 rows)"
                  className="soc-btn-primary inline-flex h-8 select-none items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-semibold text-white transition active:scale-[0.98]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </a>
              </div>

              {/* Mobile Right Quick Triggers (<640px) */}
              <div className="flex items-center gap-1.5 sm:hidden">
                <button
                  type="button"
                  onClick={() => setTestCsvOpen(true)}
                  aria-label="View test.csv"
                  title="View test.csv"
                  className="inline-flex h-9 w-9 select-none items-center justify-center rounded-full border border-[#D4D4D8] bg-white text-[#111111] shadow-2xs transition hover:border-[#000000]"
                >
                  <FileSpreadsheet className="h-4 w-4 text-[#E85002]" />
                </button>
                <button
                  type="button"
                  disabled={isBatchScoring || !data}
                  onClick={() => runSampleBatch(true)}
                  aria-label="Run 25-Row Sample Batch"
                  title="Run 25-Row Sample Batch"
                  className="inline-flex h-9 w-9 select-none items-center justify-center rounded-full border border-[#FFE3B3] bg-[#FFF3E8] text-[#C10801] shadow-2xs transition hover:bg-[#FFE3B3] disabled:opacity-50"
                >
                  {isBatchScoring ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#E85002]" />
                  ) : (
                    <Play className="h-4 w-4 fill-[#E85002] text-[#E85002]" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Mobile-only unobtrusive offline bar (only renders if API unreachable) */}
          {healthChecked && !backendOnline && (
            <div className="flex items-center justify-center gap-1.5 border-t border-[#FFE3B3] bg-[#FFF7EB] px-4 py-1 text-[11px] font-medium text-[#EA6113] sm:hidden">
              <span className="h-1.5 w-1.5 rounded-full bg-[#F88F22]" />
              Offline mode — static dashboard metrics active
            </div>
          )}
        </header>

        {/* Page Body */}
        <main className="flex-1 p-3.5 pb-24 sm:p-6 sm:pb-10">{children}</main>
      </div>

      {/* Persistent Floating Bottom-Right AI Copilot Button */}
      {!copilotOpen && (
        <button
          type="button"
          onClick={() => openCopilot()}
          aria-label="Open AI Copilot"
          title="Open AI Copilot"
          className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 inline-flex h-[52px] w-[52px] select-none items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#111111] text-xs font-semibold text-white shadow-lg ring-1 ring-white/15 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#000000] hover:shadow-xl active:scale-95 sm:right-6 sm:bottom-6 sm:h-auto sm:w-auto sm:px-4 sm:py-3"
        >
          <Bot className="h-6 w-6 text-[#F88F22] sm:h-4 sm:w-4" />
          <span className="hidden sm:inline">AI Copilot</span>
        </button>
      )}

      <CopilotDrawer />
      <TestCsvDrawer />
    </div>
  );
}
