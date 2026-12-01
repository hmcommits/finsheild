"use client";

import React from "react";

interface RiskGaugeProps {
  probability: number; // 0.0 to 1.0
  threshold?: number; // default 0.172
  size?: "sm" | "md" | "lg";
}

export function RiskGauge({
  probability,
  threshold = 0.172,
  size = "md",
}: RiskGaugeProps) {
  const clamped = Math.max(0, Math.min(1, probability));
  const pct = clamped * 100;

  const cx = 110;
  const cy = 108;
  const r = 84;
  const circumference = Math.PI * r;
  const dashOffset = circumference * (1 - clamped);

  const thrAngleRad = Math.PI * (1 - Math.max(0, Math.min(1, threshold)));
  const tickInnerR = r - 11;
  const tickOuterR = r + 11;
  const tx1 = cx + tickInnerR * Math.cos(thrAngleRad);
  const ty1 = cy - tickInnerR * Math.sin(thrAngleRad);
  const tx2 = cx + tickOuterR * Math.cos(thrAngleRad);
  const ty2 = cy - tickOuterR * Math.sin(thrAngleRad);

  const isFraud = clamped >= threshold;
  const isBorderline = clamped >= 0.14 && clamped <= 0.22;
  const textColor = isFraud
    ? isBorderline
      ? "#EA6113"
      : "#C10801"
    : isBorderline
      ? "#EA6113"
      : "#15803D";

  const strokeUrl = isFraud
    ? "url(#gaugeSunsetFraud)"
    : isBorderline
      ? "url(#gaugeSunsetWarn)"
      : "url(#gaugeSafe)";

  const widthClass =
    size === "lg"
      ? "w-64 max-w-full"
      : size === "sm"
        ? "w-44 max-w-full"
        : "w-56 max-w-full";

  return (
    <div className={`relative flex flex-col items-center ${widthClass}`}>
      <svg
        viewBox="0 0 220 128"
        className="w-full overflow-visible"
        aria-label={`Risk score ${pct.toFixed(1)}%`}
      >
        <defs>
          <linearGradient id="gaugeSunsetFraud" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#F88F22" />
            <stop offset="55%" stopColor="#E85002" />
            <stop offset="100%" stopColor="#C10801" />
          </linearGradient>
          <linearGradient id="gaugeSunsetWarn" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FBB931" />
            <stop offset="100%" stopColor="#EA6113" />
          </linearGradient>
          <linearGradient id="gaugeSafe" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#34D399" />
            <stop offset="100%" stopColor="#10B981" />
          </linearGradient>
        </defs>

        {/* Background track */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="#EFEFEF"
          strokeWidth="14"
          strokeLinecap="round"
        />

        {/* Active arc */}
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={strokeUrl}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition:
              "stroke-dashoffset 450ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        />

        {/* Threshold tick marker */}
        <line
          x1={tx1}
          y1={ty1}
          x2={tx2}
          y2={ty2}
          stroke="#111111"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <text
          x={tx2}
          y={ty2 - 6}
          textAnchor="middle"
          fill="#111111"
          fontSize="9"
          fontWeight="700"
        >
          THR {(threshold * 100).toFixed(1)}%
        </text>

        {/* Scale labels */}
        <text
          x={cx - r}
          y={cy + 16}
          textAnchor="middle"
          fill="#A7A7A7"
          fontSize="9"
        >
          0%
        </text>
        <text
          x={cx + r}
          y={cy + 16}
          textAnchor="middle"
          fill="#A7A7A7"
          fontSize="9"
        >
          100%
        </text>
      </svg>

      <div className="-mt-12 flex flex-col items-center text-center">
        <span
          className="tabular-mono text-3xl font-extrabold tracking-tight"
          style={{ color: textColor }}
        >
          {pct.toFixed(1)}%
        </span>
        <span className="mt-0.5 text-[10px] font-semibold tracking-widest text-[#646464] uppercase">
          Blended Fraud Risk
        </span>
      </div>
    </div>
  );
}
