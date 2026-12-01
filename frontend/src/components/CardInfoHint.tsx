"use client";

import React, { useEffect, useRef, useState } from "react";
import { Info } from "lucide-react";

interface CardInfoHintProps {
  text: string;
  variant?: "muted" | "light";
}

export function CardInfoHint({ text, variant = "muted" }: CardInfoHintProps) {
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const open = pinned || hovered;

  useEffect(() => {
    if (!pinned) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setPinned(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPinned(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [pinned]);

  const iconTone =
    variant === "light"
      ? "text-white/35 hover:text-white/90 focus-visible:text-white/90"
      : "text-[#9CA3AF]/45 hover:text-[#4B5563] focus-visible:text-[#4B5563]";

  return (
    <div
      ref={containerRef}
      className="absolute right-2.5 bottom-2 z-10"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setPinned((prev) => !prev)}
        aria-label={text}
        aria-expanded={open}
        className={`flex h-5 w-5 items-center justify-center rounded-full transition-colors focus:outline-none ${iconTone}`}
      >
        <Info className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div
          role="tooltip"
          className="pointer-events-none absolute right-0 bottom-full mb-1.5 w-56 rounded-xl border border-[#2A2A2A] bg-[#141414]/95 px-3 py-2 text-left text-[11px] leading-snug font-normal text-white shadow-xl backdrop-blur-xs"
        >
          {text}
        </div>
      )}
    </div>
  );
}
