"use client";

import React from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { useSoc } from "./SocContext";

interface TourStop {
  route: string;
  label: string;
  talkingPoint: string;
}

const TOUR_STOPS: TourStop[] = [
  {
    route: "/",
    label: "1. Command Center",
    talkingPoint:
      "XGBoost + CatBoost + ExtraTrees ensemble with 6/6 submission contract checks passed and synced predictions.csv proof.",
  },
  {
    route: "/defense",
    label: "2. Model Defense",
    talkingPoint:
      "Default 0.50 thresholding collapses Recall; smoothed OOF Top-K plateau calibration optimizes F1 & Recall alongside 23–04h & >3× spend cliffs.",
  },
  {
    route: "/queue",
    label: "3. Audit Queue",
    talkingPoint:
      "Search and triage all 2,000 test transactions by borderline zone or XGB/CatBoost/ET model spread, and inspect native TreeSHAP waterfalls.",
  },
  {
    route: "/sandbox",
    label: "4. Live Sandbox",
    talkingPoint:
      "Tweak any of the 13 transaction inputs live against FastAPI and click 'Apply Patch & Flip Verdict' on counterfactual cards to watch decisions flip in real time.",
  },
  {
    route: "/verify",
    label: "5. Verify & Export",
    talkingPoint:
      "Upload any CSV or run the 25-row stress batch against /api/score-csv to prove format compliance and download a validated predictions.csv.",
  },
];

export function JudgeTourBar() {
  const { tourOpen, setTourOpen } = useSoc();
  const pathname = usePathname();
  const router = useRouter();

  if (!tourOpen) return null;

  const activeIdx = Math.max(
    0,
    TOUR_STOPS.findIndex((stop) => stop.route === pathname)
  );
  const current = TOUR_STOPS[activeIdx];

  const goTo = (idx: number) => {
    const clamped = Math.max(0, Math.min(TOUR_STOPS.length - 1, idx));
    router.push(TOUR_STOPS[clamped].route);
  };

  return (
    <div className="fixed right-3 bottom-3 left-3 z-40 mx-auto max-w-4xl sm:right-4 sm:bottom-4 sm:left-4 lg:left-[272px]">
      <div className="rounded-2xl border border-[#D4D4D8] bg-[#FFFFFF] px-3.5 py-2.5 shadow-[0_12px_40px_rgba(0,0,0,0.12)] sm:px-4 sm:py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FFE3B3] bg-[#FFF3E8] px-2.5 py-0.5 text-[11px] font-bold text-[#E85002]">
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">60-Second Judge Tour</span>
              <span className="sm:hidden">Judge Tour</span>
            </span>
            <span className="tabular-mono rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[10px] font-bold text-[#333333] sm:hidden">
              {activeIdx + 1} / {TOUR_STOPS.length}
            </span>
            <div className="hidden items-center gap-1 sm:flex">
              {TOUR_STOPS.map((stop, idx) => (
                <button
                  key={stop.route}
                  type="button"
                  onClick={() => goTo(idx)}
                  className={`select-none rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                    idx === activeIdx
                      ? "bg-[#000000] text-white"
                      : "text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
                  }`}
                >
                  {stop.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={activeIdx === 0}
              onClick={() => goTo(activeIdx - 1)}
              className="inline-flex select-none items-center gap-1 rounded-full border border-[#D4D4D8] bg-[#F9F9F9] px-3 py-1 text-xs font-semibold text-[#111111] transition hover:bg-[#F3F4F6] disabled:opacity-40"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              onClick={() =>
                activeIdx < TOUR_STOPS.length - 1
                  ? goTo(activeIdx + 1)
                  : setTourOpen(false)
              }
              className="inline-flex select-none items-center gap-1 rounded-full bg-[#E85002] px-3.5 py-1 text-xs font-semibold text-white transition hover:bg-[#C10801]"
            >
              {activeIdx < TOUR_STOPS.length - 1 ? (
                <>
                  Next Stop
                  <ArrowRight className="h-3.5 w-3.5" />
                </>
              ) : (
                "Finish Tour"
              )}
            </button>
            <button
              type="button"
              onClick={() => setTourOpen(false)}
              className="select-none rounded-lg p-1 text-[#646464] hover:bg-[#F3F4F6] hover:text-[#111111]"
              aria-label="Close Judge Tour"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <p className="mt-2 text-xs leading-relaxed text-[#333333]">
          <span className="font-bold text-[#E85002]">{current.label}:</span>{" "}
          {current.talkingPoint}
        </p>
      </div>
    </div>
  );
}
