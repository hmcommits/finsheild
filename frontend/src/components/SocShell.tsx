"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
  Compass,
  Download,
  FileCheck2,
  FlaskConical,
  LayoutDashboard,
  ListFilter,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";
import { useSoc } from "./SocContext";
import { CopilotDrawer } from "./CopilotDrawer";
import { JudgeTourBar } from "./JudgeTourBar";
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
    openCopilot,
    tourOpen,
    setTourOpen,
  } = useSoc();

  const checksObj = data?.meta.validation_checks;
  const passedChecks = checksObj
    ? Object.values(checksObj).filter(Boolean).length
    : 0;
  const totalChecks = checksObj ? Object.keys(checksObj).length : 6;
  const allChecksValid = checksObj
    ? Object.values(checksObj).every(Boolean)
    : false;

  const activeNav = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Brand */}
        <Link href="/" className="mb-6 flex items-center gap-3 px-2 pt-1">
          <BrandLogo size="md" className="shadow-md shadow-[#E85002]/15" />
          <div>
            <div className="text-base tracking-wider text-[#000000]" style={{ fontFamily: "var(--font-righteous), sans-serif" }}>
              FINSHEILD
            </div>
            <div className="tabular-mono text-[10px] font-bold tracking-wider text-[#E85002] uppercase">
              Fraud Intelligence
            </div>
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
                className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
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
                        : "border border-[#EAECEF] bg-[#F9F9F9] text-[#333333]"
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

      {/* Model Signature Footer */}
      <div className="rounded-2xl border border-[#EAECEF] bg-[#F9F9F9] p-3.5 text-xs">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold tracking-wider text-[#646464] uppercase">
            Active v2 Model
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
  );

  return (
    <div className="soc-ambient-bg min-h-screen overflow-x-clip text-[#111111]">
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-[#EAECEF] bg-[#FFFFFF] lg:block">
        {activeNav}
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/30 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-[280px] max-w-[85vw] overflow-y-auto border-r border-[#EAECEF] bg-[#FFFFFF]">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="absolute top-3.5 right-3.5 rounded-lg p-1.5 text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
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
        {/* Top Status Bar */}
        <header className="sticky top-0 z-20 border-b border-[#EAECEF] bg-[#FFFFFF]/90 px-3 py-2.5 backdrop-blur-md sm:px-6 sm:py-3">
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                className="shrink-0 rounded-lg border border-[#EAECEF] bg-[#F9F9F9] p-2 text-[#111111] lg:hidden"
                aria-label="Open menu"
              >
                <Menu className="h-4 w-4" />
              </button>
              <div className="flex min-w-0 items-center gap-2">
                <BrandLogo size="sm" className="lg:hidden" />
                <span className="truncate text-xs font-semibold tracking-wider text-[#646464] uppercase sm:text-sm">
                  <span className="text-sm font-normal text-[#000000] sm:text-base" style={{ fontFamily: "var(--font-righteous), sans-serif" }}>FINSHEILD</span>
                  <span className="hidden font-semibold text-[#646464] sm:inline">
                    {" // Fraud Intelligence"}
                  </span>
                </span>
                <span className="hidden rounded-full border border-[#EAECEF] bg-[#F3F4F6] px-2.5 py-0.5 text-[10px] font-semibold text-[#646464] sm:inline-block">
                  v2 Ensemble
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              {/* Live FastAPI + LLM Status Pill */}
              <div
                className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[10px] font-semibold sm:px-2.5 sm:text-[11px] ${
                  backendOnline
                    ? "border-[#EAECEF] bg-[#F9F9F9] text-[#111111]"
                    : "border-[#FFE3B3] bg-[#FFF7EB] text-[#EA6113]"
                }`}
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    backendOnline ? "bg-[#10B981]" : "bg-[#F88F22]"
                  }`}
                />
                <span className="tabular-mono sm:hidden">
                  {backendOnline
                    ? `API · ${health?.llm_provider || "ready"}`
                    : "API OFFLINE"}
                </span>
                <span className="tabular-mono hidden sm:inline">
                  {backendOnline
                    ? `API ONLINE • ${health?.llm_provider || "ready"}`
                    : "API OFFLINE (Static Artifacts)"}
                </span>
              </div>

              {/* Submission Contract Pill */}
              <div
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold xl:inline-flex ${
                  allChecksValid
                    ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#15803D]"
                    : "border-[#EAECEF] bg-[#F9F9F9] text-[#646464]"
                }`}
              >
                <span className="relative flex h-2 w-2">
                  {allChecksValid && (
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#10B981] opacity-75" />
                  )}
                  <span
                    className={`relative inline-flex h-2 w-2 rounded-full ${
                      allChecksValid ? "bg-[#10B981]" : "bg-[#A7A7A7]"
                    }`}
                  />
                </span>
                <span className="tabular-mono">
                  {data
                    ? `predictions.csv VALIDATED • ${passedChecks}/${totalChecks} Checks`
                    : "Loading Contract..."}
                </span>
              </div>

              {/* Download predictions.csv */}
              <a
                href={getDownloadPredictionsUrl()}
                download="predictions.csv"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#E85002] px-2.5 py-1.5 text-[11px] font-semibold text-white shadow-sm transition hover:bg-[#C10801] sm:px-3.5 sm:text-xs"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Download predictions.csv</span>
                <span className="sm:hidden">CSV</span>
              </a>

              {/* 60-Second Judge Tour Toggle */}
              <button
                type="button"
                onClick={() => setTourOpen(!tourOpen)}
                className={`inline-flex items-center gap-1.5 rounded-full bg-[#000000] px-2.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#141414] sm:px-3.5 sm:text-xs ${
                  tourOpen ? "ring-2 ring-[#E85002] ring-offset-1" : ""
                }`}
              >
                <Compass className="h-3.5 w-3.5 text-[#F88F22]" />
                <span className="hidden md:inline">60-Second Judge Tour</span>
                <span className="md:hidden">Tour</span>
              </button>

              {/* AI Copilot Button */}
              <button
                type="button"
                onClick={() => openCopilot()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#FBCFC2] bg-[#FFF1EC] px-2.5 py-1.5 text-[11px] font-semibold text-[#C10801] transition hover:bg-[#FFE3B3]/70 sm:px-3.5 sm:text-xs"
              >
                <Bot className="h-3.5 w-3.5 text-[#E85002]" />
                <span className="hidden sm:inline">AI Copilot</span>
                <span className="sm:hidden">Copilot</span>
              </button>
            </div>
          </div>
        </header>

        {/* Page Body */}
        <main
          className={`flex-1 p-3.5 sm:p-6 ${
            tourOpen ? "pb-44 sm:pb-28" : "pb-10"
          }`}
        >
          {children}
        </main>
      </div>

      <CopilotDrawer />
      <JudgeTourBar />
    </div>
  );
}
