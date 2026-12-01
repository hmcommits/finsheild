"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useIsClient, useIsMobile } from "@/lib/useIsClient";
import type { RiskHistogramBin } from "@/lib/types";

interface RiskHistogramChartProps {
  bins: RiskHistogramBin[];
  threshold: number;
}

export function RiskHistogramChart({
  bins,
  threshold,
}: RiskHistogramChartProps) {
  const mounted = useIsClient();
  const isMobile = useIsMobile();

  const cutoffBucket =
    bins.find((b) => threshold >= b.min && threshold < b.max)?.bucket ||
    "17–22%";

  return (
    <div className="h-[300px] w-full min-w-0">
      {!mounted ? (
        <div className="h-full w-full animate-pulse rounded-xl bg-[#F3F4F6]" />
      ) : (
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <BarChart
            data={bins}
            margin={{
              top: 22,
              right: isMobile ? 8 : 16,
              left: 0,
              bottom: 8,
            }}
          >
            <defs>
              <linearGradient id="histSunsetGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E85002" stopOpacity={0.96} />
                <stop offset="55%" stopColor="#F88F22" stopOpacity={0.78} />
                <stop offset="100%" stopColor="#FFE3B3" stopOpacity={0.45} />
              </linearGradient>
            </defs>
            <CartesianGrid
              stroke="#EFEFEF"
              strokeDasharray="3 3"
              vertical={false}
            />
            <XAxis
              dataKey="bucket"
              interval={isMobile ? 1 : 0}
              tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
              axisLine={{ stroke: "#E5E7EB" }}
              tickLine={false}
            />
            <YAxis
              width={isMobile ? 36 : 44}
              tick={{ fill: "#646464", fontSize: isMobile ? 10 : 11 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: "rgba(232, 80, 2, 0.05)" }}
              content={({ active, payload }) => {
                if (!active || !payload || !payload.length) return null;
                const row = payload[0].payload as RiskHistogramBin;
                return (
                  <div className="rounded-xl border border-[#2A2A2A] bg-[#141414] px-3.5 py-2.5 text-xs text-white shadow-2xl">
                    <div className="tabular-mono font-semibold text-white">
                      Risk Band {row.bucket}
                    </div>
                    <div className="mt-1.5 space-y-1">
                      <div className="flex justify-between gap-4 text-[#D1D5DB]">
                        <span>Total Rows:</span>
                        <span className="tabular-mono font-semibold text-white">
                          {row.count.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-[#F88F22]">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#F88F22]" />
                          Flagged (1):
                        </span>
                        <span className="tabular-mono font-semibold">
                          {row.flagged_count.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 text-[#A7A7A7]">
                        <span className="flex items-center gap-1.5">
                          <span className="h-2 w-2 rounded-full bg-[#D9C3AB]" />
                          Cleared (0):
                        </span>
                        <span className="tabular-mono font-semibold text-white">
                          {row.legit_count.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
              formatter={(value) => (
                <span className="text-[#333333]">{value}</span>
              )}
            />
            <ReferenceLine
              x={cutoffBucket}
              stroke="#C10801"
              strokeWidth={2}
              strokeDasharray="4 4"
              label={{
                value: `Cutoff ${threshold.toFixed(3)}`,
                position: "top",
                fill: "#C10801",
                fontSize: 11,
                fontWeight: 700,
              }}
            />
            <Bar
              dataKey="legit_count"
              name="Cleared Legitimate (0)"
              stackId="risk"
              fill="#E5E7EB"
              radius={[0, 0, 0, 0]}
            />
            <Bar
              dataKey="flagged_count"
              name="Flagged Fraud (1)"
              stackId="risk"
              fill="url(#histSunsetGrad)"
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      )}
    </div>
  );
}
