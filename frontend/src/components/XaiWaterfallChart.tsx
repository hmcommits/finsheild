"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useIsClient, useIsMobile } from "@/lib/useIsClient";
import type { XaiContribution } from "@/lib/types";

interface XaiWaterfallChartProps {
  contributions: XaiContribution[];
  heightClass?: string;
}

export function XaiWaterfallChart({
  contributions,
  heightClass = "h-[260px]",
}: XaiWaterfallChartProps) {
  const mounted = useIsClient();
  const isMobile = useIsMobile();

  if (!contributions || contributions.length === 0) {
    return (
      <div
        className={`${heightClass} flex items-center justify-center rounded-xl border border-[#D4D4D8] bg-[#F9F9F9] text-xs text-[#646464]`}
      >
        No XAI contributions available.
      </div>
    );
  }

  const maxAbs = Math.max(
    0.25,
    ...contributions.map((c) => Math.abs(c.impact))
  );
  const domainLimit = Number((maxAbs * 1.18).toFixed(2));

  return (
    <div className={`${heightClass} w-full min-w-0`}>
      {!mounted ? (
        <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
      ) : (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={contributions}
            layout="vertical"
            margin={{
              top: 6,
              right: isMobile ? 10 : 24,
              left: isMobile ? 0 : 8,
              bottom: 6,
            }}
          >
            <CartesianGrid
              stroke="#EFEFEF"
              strokeDasharray="3 3"
              horizontal={false}
            />
            <XAxis
              type="number"
              domain={[-domainLimit, domainLimit]}
              tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
              tickFormatter={(v: number) =>
                v > 0 ? `+${v.toFixed(2)}` : v.toFixed(2)
              }
              axisLine={{ stroke: "#E5E7EB" }}
              tickLine={{ stroke: "#E5E7EB" }}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={isMobile ? 108 : 158}
              tick={{
                fill: "#333333",
                fontSize: isMobile ? 10 : 11,
                fontWeight: 500,
              }}
              tickFormatter={(v: string) =>
                isMobile && v.length > 15 ? `${v.slice(0, 14)}…` : v
              }
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine x={0} stroke="#D1D5DB" strokeWidth={1.5} />
            <Tooltip
              cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
              content={({ active, payload }) => {
                if (!active || !payload || !payload.length) return null;
                const item = payload[0].payload as XaiContribution;
                const up = item.impact >= 0;
                return (
                  <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                    <div className="font-semibold text-white">
                      {item.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#A7A7A7]">
                      Feature:{" "}
                      <span className="font-mono text-white">{item.feature}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 font-semibold">
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: up ? "#F88F22" : "#10B981" }}
                      />
                      <span
                        className={`tabular-mono ${
                          up ? "text-[#F88F22]" : "text-[#34D399]"
                        }`}
                      >
                        {up ? "+" : ""}
                        {item.impact.toFixed(4)} log-odds ({up ? "risk ↑" : "risk ↓"})
                      </span>
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="impact" radius={[4, 4, 4, 4]} barSize={16}>
              {contributions.map((entry, idx) => (
                <Cell
                  key={`${entry.feature}-${idx}`}
                  fill={entry.impact >= 0 ? "#E85002" : "#10B981"}
                  fillOpacity={0.92}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
