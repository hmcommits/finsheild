"use client";

import React, { useEffect, useRef, useState } from "react";
import { Info, RotateCcw } from "lucide-react";

interface FlipKpiCardProps {
  variant?: "brand" | "default";
  backTitle: string;
  backDescription: string;
  children: React.ReactNode;
}

export function FlipKpiCard({
  variant = "default",
  backTitle,
  backDescription,
  children,
}: FlipKpiCardProps) {
  const [flipped, setFlipped] = useState(false);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const isBrand = variant === "brand";

  useEffect(() => {
    if (!flipped) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFlipped(false);
    };
    const onOutsideClick = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        setFlipped(false);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onOutsideClick);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onOutsideClick);
    };
  }, [flipped]);

  const cardSurface = isBrand
    ? "brand-gradient-card rounded-2xl text-white"
    : "soc-card text-[#111111]";

  const infoBtnTone = isBrand
    ? "bg-white/20 text-white ring-1 ring-white/35 group-hover:bg-white/30 hover:scale-105 focus-visible:ring-2 focus-visible:ring-white"
    : "border border-[#D4D4D8] bg-[#F9F9F9] text-[#52525B] group-hover:border-[#E85002]/50 group-hover:bg-[#FFF3E8] group-hover:text-[#E85002] hover:scale-105 focus-visible:ring-2 focus-visible:ring-[#E85002]";

  const backFlipTone = isBrand
    ? "bg-white/15 text-white ring-1 ring-white/25 hover:bg-white/25"
    : "border border-[#D4D4D8] bg-[#F9F9F9] text-[#333333] hover:border-[#E85002]/50 hover:text-[#E85002]";

  return (
    <div
      ref={cardRef}
      className="group relative h-full"
      style={{
        perspective: "1200px",
        zIndex: flipped ? 20 : "auto",
      }}
    >
      <div
        className="relative h-full w-full will-change-transform"
        style={{
          transformStyle: "preserve-3d",
          transform: flipped ? "rotateY(180deg)" : "rotateY(0deg)",
          transition: "transform 520ms cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
        {/* Front Face */}
        <div
          onClick={() => setFlipped(true)}
          className={`${cardSurface} relative h-full min-h-[146px] cursor-pointer select-none p-4 transition-shadow duration-200 hover:shadow-md sm:min-h-[164px] sm:p-5 ${
            flipped ? "pointer-events-none" : ""
          }`}
          style={{
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
          }}
        >
          {children}

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFlipped(true);
            }}
            aria-label={`Explain ${backTitle}`}
            aria-expanded={flipped}
            title={`Click card or i icon to explain ${backTitle}`}
            className={`absolute right-2.5 bottom-2.5 z-10 flex h-7 w-7 cursor-pointer select-none items-center justify-center rounded-full transition-all duration-200 focus:outline-none ${infoBtnTone}`}
          >
            <Info className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Back Face */}
        <div
          role="button"
          tabIndex={flipped ? 0 : -1}
          onClick={() => setFlipped(false)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setFlipped(false);
            }
          }}
          aria-label={`Flip ${backTitle} card back`}
          className={`${cardSurface} absolute inset-0 flex h-full min-h-[146px] cursor-pointer flex-col justify-between gap-2 overflow-y-auto p-3.5 select-none sm:min-h-[164px] sm:p-4 ${
            flipped ? "" : "pointer-events-none"
          }`}
          style={{
            position: "absolute",
            inset: 0,
            backfaceVisibility: "hidden",
            WebkitBackfaceVisibility: "hidden",
            transform: "rotateY(180deg)",
          }}
        >
          <span
            className={`shrink-0 text-[10px] leading-tight font-bold tracking-wider uppercase sm:text-[11px] ${
              isBrand ? "text-white/85" : "text-[#E85002]"
            }`}
          >
            {backTitle}
          </span>

          <p
            className={`text-[11px] leading-[1.45] font-medium sm:text-xs sm:leading-[1.45] ${
              isBrand ? "text-white/95" : "text-[#333333]"
            }`}
          >
            {backDescription}
          </p>

          <div className="flex shrink-0 items-center justify-end">
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${backFlipTone}`}
            >
              <RotateCcw className="h-3 w-3" />
              Back
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
