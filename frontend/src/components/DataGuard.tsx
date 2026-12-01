"use client";

import React from "react";
import { AlertTriangle } from "lucide-react";
import { useSoc } from "./SocContext";
import type { DashboardData } from "@/lib/types";

export function DataGuard({
  children,
}: {
  children: (data: DashboardData) => React.ReactNode;
}) {
  const { data, dataLoading, dataError } = useSoc();

  if (dataLoading) {
    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-32 animate-pulse rounded-2xl border border-[#EAECEF] bg-white"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-[#EAECEF] bg-white" />
        <div className="h-72 animate-pulse rounded-2xl border border-[#EAECEF] bg-white" />
      </div>
    );
  }

  if (dataError || !data) {
    return (
      <div className="rounded-2xl border border-[#FBCFC2] bg-[#FFF1EC] p-6 text-sm text-[#C10801]">
        <div className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-4 w-4" />
          Unable to load dashboard artifacts
        </div>
        <p className="mt-2 text-xs text-[#646464]">
          {dataError || "Missing frontend/public/data/dashboard_data.json."} Run{" "}
          <code className="tabular-mono rounded bg-white px-1.5 py-0.5 font-mono text-[#C10801]">
            python backend/export_artifacts.py --sync-predictions data/predictions.csv
          </code>{" "}
          to regenerate artifacts.
        </p>
      </div>
    );
  }

  return <>{children(data)}</>;
}
