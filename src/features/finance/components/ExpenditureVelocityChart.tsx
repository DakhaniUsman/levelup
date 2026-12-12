"use client";

import { useState } from "react";
import { Receipt } from "lucide-react";
import type { ExpenditureBarItem } from "../services/financial-analytics.service";
import { formatCategoryLabel, getCategoryColor } from "../constants/categories";
import type { FinanceTimeView } from "../utils/date";
import { formatDisplayDate } from "../utils/date";

interface ExpenditureVelocityChartProps {
  view: FinanceTimeView;
  bars: ExpenditureBarItem[];
  selectedDate: string;
  periodLabel: string;
  highestSpendingDay: { date: string; amount: number } | null;
  onHoverBar: (bar: ExpenditureBarItem | null) => void;
  onSelectDate?: (date: string) => void;
  isLoading?: boolean;
}

export default function ExpenditureVelocityChart({
  view,
  bars,
  selectedDate,
  periodLabel,
  highestSpendingDay,
  onHoverBar,
  onSelectDate,
  isLoading = false,
}: ExpenditureVelocityChartProps) {
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);

  const hoveredBar = hoveredKey
    ? bars.find((b) => b.key === hoveredKey) || null
    : null;

  const totalBarsAmount = bars.reduce((s, b) => s + (b.amount || 0), 0);
  const maxAmt = Math.max(500, ...bars.map((b) => b.amount || 0));

  const handleEnter = (bar: ExpenditureBarItem) => {
    setHoveredKey(bar.key);
    onHoverBar(bar);
  };

  const handleLeaveChart = () => {
    setHoveredKey(null);
    onHoverBar(null);
  };

  const chartTitle =
    view === "DAY"
      ? "INTRADAY EXPENDITURE VELOCITY"
      : view === "WEEK"
      ? "WEEKLY EXPENDITURE VELOCITY"
      : "DAILY EXPENDITURE VELOCITY";

  const chartSubtitle =
    view === "DAY"
      ? `Hourly spend timestamps for ${periodLabel}`
      : view === "WEEK"
      ? `Daily expenditure bars for ${periodLabel}`
      : `Day-by-day spending pattern for ${periodLabel}`;

  return (
    <div className="hud-card p-6 rounded-2xl border border-[#1F2435] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#1F2435]">
        <div>
          <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-400" />
            <span>{chartTitle}</span>
          </h2>
          <p className="text-[11px] text-[#94A3B8]">{chartSubtitle}</p>
        </div>

        <div className="flex items-center gap-3 text-[10px] text-[#94A3B8]">
          {view !== "DAY" && (
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-sm bg-[#00F0FF] shadow-[0_0_6px_rgba(0,240,255,0.6)]" />
              <span>Selected: {formatDisplayDate(selectedDate)}</span>
            </span>
          )}
          {highestSpendingDay && (
            <span className="text-[#64748B]">
              Peak: {formatDisplayDate(highestSpendingDay.date)} (₹
              {highestSpendingDay.amount.toLocaleString("en-IN")})
            </span>
          )}
        </div>
      </div>

      {/* Live Hover Tooltip Bar */}
      <div className="min-h-[38px] px-3 py-2 rounded-xl bg-[#090A0F] border border-[#1F2435] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {hoveredBar ? (
          <>
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#00F0FF]" />
              <span className="font-bold text-white">{hoveredBar.label}</span>
              <span className="text-[#64748B]">
                ({hoveredBar.transactionCount}{" "}
                {hoveredBar.transactionCount === 1 ? "tx" : "txs"})
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {hoveredBar.categoryDistribution.slice(0, 3).map((cat) => (
                <span key={cat.category} className="flex items-center gap-1 text-[#CBD5E1]">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: getCategoryColor(cat.category) }}
                  />
                  <span>{formatCategoryLabel(cat.category)}:</span>
                  <strong className="text-white">
                    ₹{cat.amount.toLocaleString("en-IN")}
                  </strong>
                </span>
              ))}
              <span className="font-bold text-[#00F0FF]">
                Total: ₹{hoveredBar.amount.toLocaleString("en-IN")}
              </span>
            </div>
          </>
        ) : (
          <span className="text-[#64748B]">
            Hover over any bar to inspect date totals and preview its category breakdown in the donut chart.
          </span>
        )}
      </div>

      {/* Chart Body */}
      {isLoading ? (
        <div className="h-52 flex items-center justify-center text-[#64748B]">
          Loading expenditure bars...
        </div>
      ) : bars.length === 0 || (view === "DAY" && totalBarsAmount === 0) ? (
        <div className="h-52 flex flex-col items-center justify-center text-center border border-dashed border-[#1F2435] rounded-xl bg-[#090A0F]/60">
          <span className="text-xs text-[#94A3B8]">
            No expenses recorded for {periodLabel}.
          </span>
          <span className="text-[10px] text-[#64748B] mt-1">
            Log an expense to populate expenditure velocity.
          </span>
        </div>
      ) : (
        <div
          className="h-52 w-full pt-2 select-none"
          onMouseLeave={handleLeaveChart}
        >
          <svg
            className="w-full h-full overflow-visible"
            viewBox="0 0 600 155"
            preserveAspectRatio="none"
          >
            <defs>
              <filter id="cyanBarGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="2.5" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Horizontal guide lines */}
            <line x1="0" y1="20" x2="600" y2="20" stroke="#1F2435" strokeDasharray="3 3" />
            <line x1="0" y1="75" x2="600" y2="75" stroke="#1F2435" strokeDasharray="3 3" />
            <line x1="0" y1="130" x2="600" y2="130" stroke="#1F2435" />

            {bars.map((bar, i) => {
              const slotWidth = 600 / bars.length;
              const gap = view === "WEEK" ? 18 : 3;
              const barWidth = Math.max(4, slotWidth - gap);
              const x = i * slotWidth + (slotWidth - barWidth) / 2;

              const rawHeight = bar.amount > 0 ? (bar.amount / maxAmt) * 105 : 0;
              const barHeight = bar.amount > 0 ? Math.max(4, rawHeight) : 2;
              const y = 130 - barHeight;

              const isHovered = hoveredKey === bar.key;
              const isSelected = view !== "DAY" && bar.date === selectedDate;
              const hasAnySelection = view !== "DAY" && bars.some((b) => b.date === selectedDate);

              let fillColor = "#1F2435";
              if (bar.amount > 0) {
                if (isSelected) {
                  fillColor = "#00F0FF";
                } else if (bar.amount > maxAmt * 0.7) {
                  fillColor = "#FF2A55";
                } else {
                  fillColor = "#10B981";
                }
              } else if (isSelected) {
                fillColor = "#00F0FF";
              }

              const opacity =
                isHovered || isSelected
                  ? 1
                  : hasAnySelection || hoveredKey !== null
                  ? 0.55
                  : 0.9;

              const showLabel =
                view === "WEEK"
                  ? true
                  : view === "DAY"
                  ? Boolean(bar.shortLabel)
                  : parseInt(bar.shortLabel, 10) % 5 === 0 ||
                    bar.shortLabel === "1" ||
                    isSelected;

              return (
                <g
                  key={bar.key}
                  className="cursor-pointer"
                  onMouseEnter={() => handleEnter(bar)}
                  onClick={() => {
                    if (view !== "DAY" && onSelectDate) {
                      onSelectDate(bar.date);
                    }
                  }}
                >
                  {/* Full-column hover hit zone so zero-spend dates also trigger clean hover & tooltip */}
                  <rect
                    x={i * slotWidth}
                    y={10}
                    width={slotWidth}
                    height={138}
                    fill={isHovered ? "rgba(0, 240, 255, 0.05)" : "transparent"}
                    rx="3"
                  />

                  {/* Highlight ring around selected or hovered bar */}
                  {(isSelected || isHovered) && (
                    <rect
                      x={x - 2}
                      y={y - 2}
                      width={barWidth + 4}
                      height={barHeight + 4}
                      rx="3"
                      fill="none"
                      stroke="#00F0FF"
                      strokeWidth="1.2"
                      strokeOpacity={isSelected ? 0.9 : 0.6}
                    />
                  )}

                  {/* Data Bar */}
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barHeight}
                    rx="2.5"
                    fill={isHovered && bar.amount > 0 ? "#00F0FF" : fillColor}
                    opacity={opacity}
                    filter={isSelected || isHovered ? "url(#cyanBarGlow)" : undefined}
                    className="transition-all duration-150"
                  />

                  {/* Value indicator above bar in Week view or on hover */}
                  {(isHovered || (view === "WEEK" && bar.amount > 0)) && (
                    <text
                      x={x + barWidth / 2}
                      y={Math.max(12, y - 6)}
                      fill={isHovered || isSelected ? "#00F0FF" : "#94A3B8"}
                      fontSize="9"
                      fontWeight="bold"
                      textAnchor="middle"
                    >
                      ₹{bar.amount.toLocaleString("en-IN")}
                    </text>
                  )}

                  {/* X-Axis label */}
                  {showLabel && (
                    <text
                      x={x + barWidth / 2}
                      y="147"
                      fill={isSelected ? "#00F0FF" : "#64748B"}
                      fontWeight={isSelected ? "bold" : "normal"}
                      fontSize={view === "WEEK" ? "9.5" : "8.5"}
                      textAnchor="middle"
                    >
                      {bar.shortLabel}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </div>
  );
}
