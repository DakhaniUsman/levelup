"use client";

import { AlertTriangle, ShieldCheck, AlertCircle, Info } from "lucide-react";
import type { OverspendingInsightItem } from "../services/financial-analytics.service";

interface OverspendingInsightsPanelProps {
  insights: OverspendingInsightItem[];
  periodLabel: string;
}

export default function OverspendingInsightsPanel({
  insights = [],
  periodLabel,
}: OverspendingInsightsPanelProps) {
  const criticalCount = insights.filter((i) => i.severity === "CRITICAL").length;

  return (
    <div className="space-y-3 font-mono">
      <div className="flex items-center justify-between pb-2 border-b border-[#1F2435]">
        <h3 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-1.5">
          <AlertCircle className="w-4 h-4 text-amber-400" />
          <span>CAPITAL DISCIPLINE &amp; OVERSPENDING INTELLIGENCE &mdash; {periodLabel}</span>
        </h3>
        <span className="text-[10px] text-[#64748B]">
          {criticalCount > 0
            ? `${criticalCount} Overspend Alert${criticalCount > 1 ? "s" : ""}`
            : "Evaluated"}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {insights.length > 0 ? (
          insights.map((item) => {
            if (item.severity === "CRITICAL") {
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/50 text-xs text-rose-200 flex items-start gap-3 shadow-[0_0_12px_rgba(244,63,94,0.15)]"
                >
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white uppercase">{item.title}</span>
                      {item.excessAmount !== undefined && item.excessAmount > 0 && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-rose-900 border border-rose-500 text-rose-300 font-bold">
                          +₹{item.excessAmount.toLocaleString("en-IN")} EXCESS
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#CBD5E1] mt-1">{item.message}</p>
                  </div>
                </div>
              );
            }

            if (item.severity === "WARNING") {
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-amber-950/25 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-3"
                >
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-white uppercase">{item.title}</span>
                    <p className="text-[11px] text-[#CBD5E1] mt-1">{item.message}</p>
                  </div>
                </div>
              );
            }

            if (item.severity === "HEALTHY") {
              return (
                <div
                  key={item.id}
                  className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/40 text-xs text-emerald-300 flex items-start gap-3 md:col-span-2"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-white uppercase">{item.title}</span>
                    <p className="text-[11px] text-emerald-200/90 mt-0.5">{item.message}</p>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-[#090A0F] border border-[#1F2435] text-xs text-[#CBD5E1] flex items-start gap-3"
              >
                <Info className="w-4 h-4 text-[#00F0FF] shrink-0 mt-0.5" />
                <div>
                  <span className="font-bold text-white uppercase">{item.title}</span>
                  <p className="text-[11px] text-[#94A3B8] mt-1">{item.message}</p>
                </div>
              </div>
            );
          })
        ) : (
          <div className="p-3.5 rounded-xl bg-[#090A0F] border border-[#1F2435] text-xs text-[#94A3B8] md:col-span-2">
            No overspending anomalies detected for {periodLabel}.
          </div>
        )}
      </div>
    </div>
  );
}
