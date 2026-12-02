"use client";

import React, { useId } from "react";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: 28,
  md: 36,
  lg: 44,
} as const;

export function BrandLogo({ size = "md", className = "" }: BrandLogoProps) {
  const px = SIZE_MAP[size];
  const uid = useId().replace(/:/g, "");
  const bgGradId = `finsheild-bg-${uid}`;
  const accentGradId = `finsheild-accent-${uid}`;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-label="FINSHEILD Logo"
    >
      <defs>
        <linearGradient
          id={bgGradId}
          x1="4"
          y1="2"
          x2="38"
          y2="38"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FBB931" />
          <stop offset="48%" stopColor="#E85002" />
          <stop offset="100%" stopColor="#C10801" />
        </linearGradient>
        <linearGradient
          id={accentGradId}
          x1="11"
          y1="12"
          x2="29"
          y2="29"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#FFE3B3" />
        </linearGradient>
      </defs>

      {/* Rounded squircle badge */}
      <rect width="40" height="40" rx="11" fill={`url(#${bgGradId})`} />
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="38.5"
        rx="10.25"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.5"
      />

      {/* Geometric Shield Silhouette */}
      <path
        d="M20 7.5L30.5 11.6V19.7C30.5 26.2 26.05 31.35 20 33.2C13.95 31.35 9.5 26.2 9.5 19.7V11.6L20 7.5Z"
        fill="rgba(255,255,255,0.16)"
        stroke={`url(#${accentGradId})`}
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* Inner Fin-Pulse / Fraud Check Vector */}
      <path
        d="M14.2 20.2H17.1L19.1 15.8L21.5 23.6L23.3 18.8H26"
        stroke="#FFFFFF"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
