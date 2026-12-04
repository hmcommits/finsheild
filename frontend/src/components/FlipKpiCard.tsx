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
    ? "text-white/35 hover:text-white/95 focus-visible:text-white/95"
    : "text-[#9CA3AF]/45 hover:text-[#4B5563] focus-visible:text-[#4B5563]";

  const backFlipTone = isBrand
    ? "text-white/55 hover:text-white"
    : "text-[#9CA3AF]/75 hover:text-[#111111]";

  return (
    <div
      ref={cardRef}
      className="relative h-full"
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
          className={`${cardSurface} relative h-full min-h-[132px] p-4 sm:min-h-[140px] sm:p-5 ${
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
            className={`absolute right-1.5 bottom-1.5 z-10 flex h-7 w-7 cursor-pointer select-none items-center justify-center rounded-full transition-all duration-200 hover:scale-110 focus:outline-none ${infoBtnTone}`}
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
          className={`${cardSurface} absolute inset-0 flex h-full cursor-pointer flex-col justify-between gap-1.5 overflow-hidden p-3.5 select-none sm:p-5 ${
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
            className={`truncate text-[10px] font-bold tracking-wider uppercase sm:text-[11px] ${
              isBrand ? "text-white/80" : "text-[#E85002]"
            }`}
          >
            {backTitle}
          </span>

          <p
            className={`my-auto text-[11px] leading-snug font-medium sm:text-xs sm:leading-relaxed ${
              isBrand ? "text-white/95" : "text-[#333333]"
            }`}
          >
            {backDescription}
          </p>

          <div className="flex items-center justify-end">
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold transition-colors ${backFlipTone}`}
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
