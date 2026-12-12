"use client";

import { useState } from "react";
import { formatCategoryLabel, getCategoryColor } from "../constants/categories";
import type { CategoryDistributionItem } from "../services/financial-analytics.service";

interface FinancialDonutChartProps {
  distribution: CategoryDistributionItem[];
  totalAmount: number;
  selectedCategory?: string | null;
  onSelectCategory?: (category: string | null) => void;
  emptyMessage?: string;
}

export default function FinancialDonutChart({
  distribution = [],
  totalAmount = 0,
  selectedCategory,
  onSelectCategory,
  emptyMessage = "No expenses recorded",
}: FinancialDonutChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const activeSlices = distribution.filter((d) => d.amount > 0);
  const safeHoveredIdx =
    hoveredIdx !== null && hoveredIdx < activeSlices.length ? hoveredIdx : null;

  // SVG parameters
  const size = 260;
  const strokeWidth = 36;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePercent = 0;

  return (
    <div className="space-y-4 font-mono">
      {/* SVG Donut Visual */}
      <div className="relative flex items-center justify-center py-2">
        {activeSlices.length > 0 && totalAmount > 0 ? (
          <div className="relative w-[220px] h-[220px] sm:w-[232px] sm:h-[232px]">
            <svg
              className="w-full h-full -rotate-90 transform"
              viewBox={`0 0 ${size} ${size}`}
            >
              {activeSlices.map((slice, idx) => {
                const slicePercent = (slice.amount / totalAmount) * 100;
                const strokeDasharray = `${(slicePercent / 100) * circumference} ${circumference}`;
                const strokeDashoffset = -((cumulativePercent / 100) * circumference);
                cumulativePercent += slicePercent;

                const color = getCategoryColor(slice.category);
                const isHovered = safeHoveredIdx === idx;
                const isSelected =
                  selectedCategory &&
                  selectedCategory.trim().toUpperCase() === slice.category.trim().toUpperCase();

                return (
                  <circle
                    key={slice.category}
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    fill="transparent"
                    stroke={color}
                    strokeWidth={isHovered || isSelected ? strokeWidth + 6 : strokeWidth}
                    strokeDasharray={strokeDasharray}
                    strokeDashoffset={strokeDashoffset}
                    opacity={
                      selectedCategory && !isSelected && !isHovered ? 0.35 : 1
                    }
                    className="transition-all duration-300 cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    onClick={() => {
                      if (onSelectCategory) {
                        onSelectCategory(isSelected ? null : slice.category);
                      }
                    }}
                  />
                );
              })}
            </svg>

            {/* Inner Center Content */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center p-4">
              <span className="text-[10px] text-[#94A3B8] uppercase tracking-wider font-bold truncate max-w-[140px]">
                {safeHoveredIdx !== null
                  ? formatCategoryLabel(activeSlices[safeHoveredIdx].category)
                  : "TOTAL SPENT"}
              </span>
              <span className="text-xl sm:text-2xl font-black text-white mt-0.5 tracking-tight">
                ₹
                {(safeHoveredIdx !== null
                  ? activeSlices[safeHoveredIdx].amount
                  : totalAmount
                ).toLocaleString("en-IN")}
              </span>
              <span className="text-[10px] text-[#00F0FF] font-bold mt-0.5">
                {safeHoveredIdx !== null
                  ? `${activeSlices[safeHoveredIdx].percentage}% of total`
                  : `${activeSlices.length} ${activeSlices.length === 1 ? "Category" : "Categories"}`}
              </span>
            </div>
          </div>
        ) : (
          <div className="w-[210px] h-[210px] rounded-full border-4 border-[#1F2435] border-dashed flex flex-col items-center justify-center text-center p-4">
            <span className="text-xs text-[#94A3B8]">{emptyMessage}</span>
            <span className="text-[10px] text-[#64748B] mt-1">₹0 spent</span>
          </div>
        )}
      </div>

      {/* Category Legend with Amounts & Percentages */}
      <div className="space-y-1.5 pt-2 border-t border-[#1F2435] max-h-60 overflow-y-auto pr-0.5">
        {activeSlices.length > 0 ? (
          activeSlices.map((cat, idx) => {
            const color = getCategoryColor(cat.category);
            const isHovered = safeHoveredIdx === idx;
            const isSelected =
              selectedCategory &&
              selectedCategory.trim().toUpperCase() === cat.category.trim().toUpperCase();

            return (
              <div
                key={cat.category}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => {
                  if (onSelectCategory) {
                    onSelectCategory(isSelected ? null : cat.category);
                  }
                }}
                className={`p-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between text-xs ${
                  isSelected || isHovered
                    ? "bg-[#131620] border-[#00F0FF]/40 shadow-[0_0_10px_rgba(0,240,255,0.15)]"
                    : "bg-[#090A0F] border-[#1F2435]/60 hover:border-[#1F2435]"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <span className="font-bold text-white text-[11px] truncate">
                    {formatCategoryLabel(cat.category)}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0 pl-2">
                  <span className="font-bold text-[#00F0FF]">
                    ₹{cat.amount.toLocaleString("en-IN")}
                  </span>
                  <span className="text-[10px] text-[#64748B] w-11 text-right font-normal">
                    ({cat.percentage}%)
                  </span>
                </div>
              </div>
            );
          })
        ) : (
          <div className="text-center text-xs text-[#64748B] py-2">
            No category breakdown for this selection.
          </div>
        )}
      </div>
    </div>
  );
}
