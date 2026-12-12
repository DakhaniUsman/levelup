"use client";

import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  IndianRupee,
  TrendingUp,
  TrendingDown,
  PieChart,
  Wallet,
  Plus,
  Calendar,
  Sliders,
  Receipt,
  Trash2,
  Edit3,
  Info,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  ChevronLeft,
  ChevronRight,
  Filter,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { IExpense } from "@/models/Expense";
import {
  MonthlyFinancialReportData,
  PeriodAnalyticsData,
  ExpenditureBarItem,
} from "@/features/finance/services/financial-analytics.service";
import { IMonthlyBudget, IIncomeSource, ICategoryBudget } from "@/models/MonthlyBudget";
import type { SafeUser } from "@/features/auth/services/auth.service";
import ExpenseModal from "@/features/expenses/components/ExpenseModal";
import ConfirmDeleteModal from "@/components/ui/ConfirmDeleteModal";
import FinancialDonutChart from "@/features/finance/components/FinancialDonutChart";
import ExpenditureVelocityChart from "@/features/finance/components/ExpenditureVelocityChart";
import OverspendingInsightsPanel from "@/features/finance/components/OverspendingInsightsPanel";
import {
  formatCategoryLabel,
  getCategoryIcon,
  STANDARD_CATEGORIES,
} from "@/features/finance/constants/categories";
import {
  FINANCE_QUERY_KEYS,
  invalidateFinanceQueries,
} from "@/features/finance/constants/query-keys";
import {
  type FinanceTimeView,
  addDays,
  addMonths,
  formatDisplayDate,
  formatMonthLabel,
  getTodayInTimezone,
  getWeekRange,
} from "@/features/finance/utils/date";

export default function FinancialIntelligencePage() {
  const queryClient = useQueryClient();

  // Read authenticated user's configured IANA timezone so dates align accurately
  const { data: currentUser } = useQuery<SafeUser | null>({
    queryKey: ["current-user"],
    queryFn: async () => {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return null;
      const json = await res.json();
      return json.data ?? null;
    },
  });

  const userTimezone = currentUser?.timezone;
  const fallbackToday = new Date().toISOString().slice(0, 10);

  // Filter & selection states (initialized deterministically for SSR, then aligned to user's timezone on mount)
  const [timeView, setTimeView] = useState<FinanceTimeView>("MONTH");
  const [selectedDate, setSelectedDate] = useState<string>(fallbackToday);
  const [selectedMonth, setSelectedMonth] = useState<string>(fallbackToday.slice(0, 7));
  const [todayInUserTz, setTodayInUserTz] = useState<string>(fallbackToday);
  const [hasManuallyNavigated, setHasManuallyNavigated] = useState(false);
  const [selectedChartCategory, setSelectedChartCategory] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [hoveredBar, setHoveredBar] = useState<ExpenditureBarItem | null>(null);

  // Sync selectedDate/month with user's configured timezone once mounted / profile loads
  useEffect(() => {
    const resolvedTz =
      userTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const tzToday = getTodayInTimezone(resolvedTz);
    setTodayInUserTz(tzToday);
    if (!hasManuallyNavigated) {
      setSelectedDate(tzToday);
      setSelectedMonth(tzToday.slice(0, 7));
    }
  }, [userTimezone, hasManuallyNavigated]);

  // Clear ephemeral hover state whenever period/view changes
  useEffect(() => {
    setHoveredBar(null);
  }, [timeView, selectedDate, selectedMonth]);

  // Modals state
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<IExpense | null>(null);
  const [isBudgetModalOpen, setIsBudgetModalOpen] = useState(false);
  const [expenseToDelete, setExpenseToDelete] = useState<IExpense | null>(null);

  // Budget form state for the modal
  const [incomesForm, setIncomesForm] = useState<IIncomeSource[]>([
    { sourceName: "Primary Salary", amount: 35000, isSalary: true },
  ]);
  const [categoriesForm, setCategoriesForm] = useState<ICategoryBudget[]>([
    { categoryName: "FOOD", allocatedAmount: 7000 },
    { categoryName: "RENT", allocatedAmount: 5000 },
    { categoryName: "ELECTRICITY_BILL", allocatedAmount: 500 },
    { categoryName: "HOME_SUPPORT", allocatedAmount: 10000 },
    { categoryName: "TRAVELLING", allocatedAmount: 2000 },
    { categoryName: "PERSONAL", allocatedAmount: 2000 },
    { categoryName: "MISCELLANEOUS", allocatedAmount: 3000 },
  ]);
  const [savingsTargetForm, setSavingsTargetForm] = useState<number>(10000);
  const [budgetNotesForm, setBudgetNotesForm] = useState<string>("");

  const activeWeekRange = getWeekRange(selectedDate);
  const periodAnchor =
    timeView === "MONTH"
      ? selectedMonth
      : timeView === "WEEK"
      ? activeWeekRange.startDate
      : selectedDate;

  // 1. Single Canonical Period Analytics Query (powers KPIs, Velocity Chart, Donut, Insights & Ledger)
  const {
    data: periodData,
    isLoading: isPeriodLoading,
    isError: isPeriodError,
    error: periodError,
  } = useQuery<PeriodAnalyticsData>({
    queryKey: FINANCE_QUERY_KEYS.period(timeView, periodAnchor),
    queryFn: async () => {
      const params = new URLSearchParams({
        view: timeView,
        date: selectedDate,
        month: selectedMonth,
      });
      const res = await fetch(`/api/finance/period?${params.toString()}`);
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || "Failed to load financial analytics");
      }
      return json.data;
    },
  });

  // 2. Fetch Monthly Financial Report & Insights (Month View)
  const { data: report } = useQuery<MonthlyFinancialReportData>({
    queryKey: FINANCE_QUERY_KEYS.report(selectedMonth),
    queryFn: async () => {
      const res = await fetch(`/api/finance/report?month=${selectedMonth}`);
      const json = await res.json();
      return json.data;
    },
    enabled: timeView === "MONTH",
  });

  // 3. Fetch Configured Monthly Budget
  const { data: budgetData } = useQuery<IMonthlyBudget>({
    queryKey: FINANCE_QUERY_KEYS.budget(selectedMonth),
    queryFn: async () => {
      const res = await fetch(`/api/finance/budget?month=${selectedMonth}`);
      const json = await res.json();
      return json.data;
    },
  });

  // Save Budget Mutation
  const saveBudgetMutation = useMutation({
    mutationFn: async (payload: unknown) => {
      const res = await fetch("/api/finance/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      return res.json();
    },
    onSuccess: () => {
      invalidateFinanceQueries(queryClient);
      setIsBudgetModalOpen(false);
    },
  });

  // Delete Expense Mutation
  const deleteExpenseMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/expenses/${id}`, { method: "DELETE" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Failed to delete expense");
      return json;
    },
    onSuccess: () => {
      invalidateFinanceQueries(queryClient);
      setExpenseToDelete(null);
    },
  });

  const handleOpenBudgetModal = () => {
    if (budgetData) {
      setIncomesForm(budgetData.incomes || []);
      setCategoriesForm(budgetData.categoryBudgets || []);
      setSavingsTargetForm(budgetData.savingsTarget || 0);
      setBudgetNotesForm(budgetData.notes || "");
    }
    setIsBudgetModalOpen(true);
  };

  const handleAddIncomeRow = () => {
    setIncomesForm([...incomesForm, { sourceName: "", amount: 0, isSalary: false }]);
  };

  const handleAddCategoryRow = () => {
    setCategoriesForm([...categoriesForm, { categoryName: "", allocatedAmount: 0 }]);
  };

  // Pure Calendar Navigators
  const handleNavigateDay = (direction: -1 | 1) => {
    setHasManuallyNavigated(true);
    const nextDate = addDays(selectedDate, direction);
    setSelectedDate(nextDate);
    setSelectedMonth(nextDate.slice(0, 7));
  };

  const handleNavigateWeek = (direction: -1 | 1) => {
    setHasManuallyNavigated(true);
    const nextDate = addDays(selectedDate, direction * 7);
    setSelectedDate(nextDate);
    setSelectedMonth(nextDate.slice(0, 7));
  };

  const handleNavigateMonth = (direction: -1 | 1) => {
    setHasManuallyNavigated(true);
    const nextMonth = addMonths(selectedMonth, direction);
    setSelectedMonth(nextMonth);
    if (!selectedDate.startsWith(nextMonth)) {
      setSelectedDate(
        todayInUserTz.startsWith(nextMonth) ? todayInUserTz : `${nextMonth}-01`
      );
    }
  };

  const handleJumpToday = () => {
    setHasManuallyNavigated(true);
    setSelectedDate(todayInUserTz);
    setSelectedMonth(todayInUserTz.slice(0, 7));
  };

  const handleSelectBarDate = (dateStr: string) => {
    setHasManuallyNavigated(true);
    setSelectedDate(dateStr);
  };

  // Canonical period values
  const overview = periodData?.monthlyOverview || null;
  const summary = periodData?.summary;
  const periodTransactions = periodData?.transactions || [];
  const periodLabel =
    periodData?.periodLabel ||
    (timeView === "DAY"
      ? formatDisplayDate(selectedDate)
      : timeView === "WEEK"
      ? activeWeekRange.label
      : formatMonthLabel(selectedMonth));

  // Donut Chart Context: Hover preview temporarily overrides period distribution, leaving restores it
  const donutDistribution = hoveredBar
    ? hoveredBar.categoryDistribution
    : periodData?.categoryDistribution || [];
  const donutTotalAmount = hoveredBar
    ? hoveredBar.amount
    : summary?.totalExpenses || 0;
  const donutSubtitle = hoveredBar
    ? `${hoveredBar.label} (Hover Preview)`
    : `${timeView === "DAY" ? "Day" : timeView === "WEEK" ? "Week" : "Month"}: ${periodLabel}`;
  const donutEmptyMsg = hoveredBar
    ? `No expenses on ${hoveredBar.label}`
    : `No expenses in ${periodLabel}`;

  // Category filter options: Standard categories + any custom categories present in current period transactions
  const ledgerCategoryOptions = (() => {
    const options = STANDARD_CATEGORIES.map((c) => ({
      value: c.value,
      label: c.label,
    }));
    const seen = new Set(options.map((o) => o.value.toUpperCase()));
    for (const tx of periodTransactions) {
      const key = (tx.category || "").trim().toUpperCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        options.push({ value: tx.category, label: formatCategoryLabel(tx.category) });
      }
    }
    return options;
  })();

  // Filtered ledger rows (respecting both time filter from backend and active category selection)
  const effectiveCategoryFilter = selectedChartCategory || categoryFilter;
  const displayExpenses = periodTransactions.filter((exp) => {
    if (!effectiveCategoryFilter || effectiveCategoryFilter === "ALL") return true;
    return (
      (exp.category || "").trim().toUpperCase() ===
      effectiveCategoryFilter.trim().toUpperCase()
    );
  });

  const filteredLedgerTotal = displayExpenses.reduce(
    (sum, e) => sum + (e.amount || 0),
    0
  );

  return (
    <div className="space-y-8 pb-16 font-mono text-xs">
      {/* 1. Header Banner & Period Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#1F2435]">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-950/40 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0 shadow-[0_0_15px_rgba(16,185,129,0.2)]">
              <IndianRupee className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white flex items-center gap-2">
                FINANCIAL INTELLIGENCE
              </h1>
              <p className="text-[#94A3B8]">
                {timeView === "DAY"
                  ? `Daily Expenditure Audit — ${periodLabel}`
                  : timeView === "WEEK"
                  ? `Weekly Cashflow Breakdown — ${periodLabel}`
                  : `Monthly Income Architecture, Dynamic Category Budgets & Capital Discipline`}
              </p>
            </div>
          </div>
        </div>

        {/* Time Filter Controls & Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Day / Week / Month Mode Tabs */}
          <div className="flex items-center rounded-xl bg-[#090A0F] border border-[#1F2435] p-1 text-xs">
            {(["DAY", "WEEK", "MONTH"] as const).map((view) => (
              <button
                key={view}
                onClick={() => {
                  setTimeView(view);
                  setSelectedChartCategory(null);
                }}
                className={`px-3 py-1 rounded-lg transition-all font-bold cursor-pointer ${
                  timeView === view
                    ? "bg-[#131620] text-[#00F0FF] border border-[#00F0FF]/30 shadow-[0_0_8px_rgba(0,240,255,0.2)]"
                    : "text-[#64748B] hover:text-white"
                }`}
              >
                {view}
              </button>
            ))}
          </div>

          {/* Period Navigator */}
          {timeView === "DAY" && (
            <div className="flex items-center rounded-xl bg-[#090A0F] border border-[#1F2435] p-1">
              <button
                onClick={() => handleNavigateDay(-1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Previous Day"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 font-bold text-white text-xs tracking-wider whitespace-nowrap">
                {formatDisplayDate(selectedDate)}
              </span>
              <button
                onClick={() => handleNavigateDay(1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Next Day"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {timeView === "WEEK" && (
            <div className="flex items-center rounded-xl bg-[#090A0F] border border-[#1F2435] p-1">
              <button
                onClick={() => handleNavigateWeek(-1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Previous Week"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 font-bold text-white text-xs tracking-wider whitespace-nowrap">
                {activeWeekRange.label}
              </span>
              <button
                onClick={() => handleNavigateWeek(1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Next Week"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {timeView === "MONTH" && (
            <div className="flex items-center rounded-xl bg-[#090A0F] border border-[#1F2435] p-1">
              <button
                onClick={() => handleNavigateMonth(-1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Previous Month"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 font-bold text-white text-xs tracking-wider whitespace-nowrap">
                {selectedMonth}
              </span>
              <button
                onClick={() => handleNavigateMonth(1)}
                className="p-1.5 rounded-lg text-[#64748B] hover:text-white transition-colors cursor-pointer"
                title="Next Month"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {selectedDate !== todayInUserTz && (
            <button
              onClick={handleJumpToday}
              className="px-2.5 py-2 rounded-xl bg-[#090A0F] border border-[#1F2435] text-[#94A3B8] hover:text-[#00F0FF] hover:border-[#00F0FF]/40 font-bold transition-all cursor-pointer"
              title="Jump to Current Date"
            >
              Today
            </button>
          )}

          <button
            onClick={handleOpenBudgetModal}
            className="px-3.5 py-2 rounded-xl bg-[#131620] border border-[#00F0FF]/40 text-[#00F0FF] hover:bg-[#00F0FF]/10 font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-[0_0_12px_rgba(0,240,255,0.15)]"
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>PLAN BUDGET</span>
          </button>

          <button
            onClick={() => {
              setExpenseToEdit(null);
              setIsExpenseModalOpen(true);
            }}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 text-[#090A0F] font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.3)]"
          >
            <Plus className="w-4 h-4" />
            <span>LOG EXPENSE</span>
          </button>
        </div>
      </div>

      {/* Error Banner */}
      {isPeriodError && (
        <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/50 text-rose-300 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>
            {(periodError as Error)?.message || "Unable to load financial intelligence data."}
          </span>
        </div>
      )}

      {/* 2. Top Overview HUD Cards — Period-Specific */}
      {timeView === "MONTH" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70 relative overflow-hidden">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>MONTHLY INCOME</span>
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-white">
                ₹{(overview?.totalIncome || 0).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              {overview?.incomesCount || 1} active income stream(s)
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70 relative overflow-hidden">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>TOTAL EXPENDITURES</span>
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span className="text-2xl sm:text-3xl font-extrabold text-rose-400">
                ₹{(summary?.totalExpenses || 0).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              Budgeted: ₹{(overview?.totalBudget || 0).toLocaleString("en-IN")} &bull;{" "}
              {summary?.transactionCount || 0} txs
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70 relative overflow-hidden">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>NET CAPITAL SAVINGS</span>
              <Wallet className="w-4 h-4 text-[#00F0FF]" />
            </div>
            <div className="mt-3 flex items-baseline gap-1">
              <span
                className={`text-2xl sm:text-3xl font-extrabold ${
                  (overview?.netSavings || 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                ₹{(overview?.netSavings || 0).toLocaleString("en-IN")}
              </span>
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              Savings Rate:{" "}
              <strong
                className={
                  (overview?.savingsRate || 0) >= 20 ? "text-emerald-400" : "text-amber-400"
                }
              >
                {overview?.savingsRate || 0}%
              </strong>
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70 relative overflow-hidden">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>BUDGET UTILIZATION</span>
              <PieChart className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-2xl sm:text-3xl font-extrabold text-white">
                {overview?.budgetUtilization || 0}%
              </span>
              <span className="text-xs text-[#64748B]">used</span>
            </div>
            <div className="mt-2.5">
              <div className="w-full h-1.5 rounded-full bg-[#1F2435] overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    (overview?.budgetUtilization || 0) > 100
                      ? "bg-rose-500 shadow-[0_0_8px_rgba(244,63,94,0.5)]"
                      : "bg-[#00F0FF]"
                  }`}
                  style={{ width: `${Math.min(100, overview?.budgetUtilization || 0)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-[#64748B] mt-1">
                <span>
                  Remaining: ₹{(overview?.remainingBudget || 0).toLocaleString("en-IN")}
                </span>
                <span>Target: ₹{(overview?.savingsTarget || 0).toLocaleString("en-IN")}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {timeView === "WEEK" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>WEEKLY EXPENDITURE</span>
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-rose-400">
              ₹{(summary?.totalExpenses || 0).toLocaleString("en-IN")}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              {summary?.transactionCount || 0} transactions in {activeWeekRange.label}
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>DAILY AVERAGE SPEND</span>
              <TrendingUp className="w-4 h-4 text-[#00F0FF]" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-white">
              ₹{(summary?.dailyAverage || 0).toLocaleString("en-IN")}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              {summary?.previousWeekTotal !== null &&
              summary?.weekOverWeekPercent !== null &&
              summary?.weekOverWeekPercent !== undefined ? (
                <span
                  className={
                    summary.weekOverWeekPercent <= 0 ? "text-emerald-400" : "text-rose-400"
                  }
                >
                  {summary.weekOverWeekPercent > 0
                    ? `+${summary.weekOverWeekPercent}%`
                    : `${summary.weekOverWeekPercent}%`}{" "}
                  vs previous week
                </span>
              ) : (
                <span>7-day calendar average</span>
              )}
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>HIGHEST SPENDING DAY</span>
              <Calendar className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-amber-400">
              ₹{(summary?.highestSpendingDay?.amount || 0).toLocaleString("en-IN")}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              {summary?.highestSpendingDay
                ? formatDisplayDate(summary.highestSpendingDay.date)
                : "No peak recorded"}
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>TOP WEEKLY CATEGORY</span>
              <PieChart className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-3 text-xl sm:text-2xl font-extrabold text-white truncate">
              {summary?.highestCategory ? summary.highestCategory.label : "None"}
            </div>
            <div className="mt-2 text-[11px] text-[#00F0FF]">
              {summary?.highestCategory
                ? `₹${summary.highestCategory.amount.toLocaleString("en-IN")} spent`
                : "No expenses this week"}
            </div>
          </div>
        </div>
      )}

      {timeView === "DAY" && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>DAY EXPENDITURE</span>
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-rose-400">
              ₹{(summary?.totalExpenses || 0).toLocaleString("en-IN")}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              Recorded on {formatDisplayDate(selectedDate)}
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>TRANSACTIONS COUNT</span>
              <Receipt className="w-4 h-4 text-[#00F0FF]" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-white">
              {summary?.transactionCount || 0}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B]">
              {periodData?.categoryDistribution.length || 0} active categories
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>HIGHEST EXPENSE</span>
              <TrendingDown className="w-4 h-4 text-amber-400" />
            </div>
            <div className="mt-3 text-2xl sm:text-3xl font-extrabold text-amber-400">
              ₹{(summary?.highestExpense?.amount || 0).toLocaleString("en-IN")}
            </div>
            <div className="mt-2 text-[11px] text-[#64748B] truncate">
              {summary?.highestExpense
                ? `${summary.highestExpense.description} (${formatCategoryLabel(
                    summary.highestExpense.category
                  )})`
                : "No transactions recorded"}
            </div>
          </div>

          <div className="hud-card p-5 rounded-2xl border border-[#1F2435] bg-[#131620]/70">
            <div className="flex justify-between items-start text-[#94A3B8]">
              <span>PRIMARY CATEGORY</span>
              <PieChart className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-3 text-xl sm:text-2xl font-extrabold text-white truncate">
              {summary?.highestCategory ? summary.highestCategory.label : "None"}
            </div>
            <div className="mt-2 text-[11px] text-[#00F0FF]">
              {summary?.highestCategory
                ? `₹${summary.highestCategory.amount.toLocaleString("en-IN")} deployed`
                : "₹0 spent today"}
            </div>
          </div>
        </div>
      )}

      {/* 3. Category-Wise Budget Adherence & Progress (Monthly Context Only) */}
      {timeView === "MONTH" && (
        <div className="hud-card p-6 rounded-2xl border border-[#1F2435] space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-[#1F2435]">
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#00F0FF]" />
                CATEGORY-WISE BUDGET ADHERENCE
              </h2>
              <p className="text-[#94A3B8] text-[11px] mt-0.5">
                Live comparison of planned allocations versus actual expenditures for{" "}
                {selectedMonth}
              </p>
            </div>
            <button
              onClick={handleOpenBudgetModal}
              className="text-[11px] text-[#00F0FF] hover:underline cursor-pointer"
            >
              Adjust Allocations
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview?.categories && overview.categories.length > 0 ? (
              overview.categories.map((cat) => {
                const CatIcon = getCategoryIcon(cat.category);
                return (
                  <div
                    key={cat.category}
                    className={`p-4 rounded-xl border transition-all space-y-2.5 ${
                      cat.isOverbudget
                        ? "bg-rose-950/20 border-rose-500/50 text-rose-200"
                        : "bg-[#090A0F] border-[#1F2435] text-[#94A3B8]"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="p-1 rounded bg-[#131620] border border-[#1F2435] text-[#00F0FF] shrink-0">
                          <CatIcon className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-white text-xs">
                          {formatCategoryLabel(cat.category)}
                        </span>
                        {cat.isOverbudget && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-950 border border-rose-500 text-rose-400">
                            OVERBUDGET
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-white font-bold">
                        ₹{cat.actual.toLocaleString("en-IN")}{" "}
                        <span className="font-normal text-[#64748B]">
                          / ₹{cat.budgeted.toLocaleString("en-IN")}
                        </span>
                      </span>
                    </div>

                    <div className="w-full h-1.5 rounded-full bg-[#1F2435] overflow-hidden">
                      <div
                        className={`h-full transition-all duration-500 ${
                          cat.isOverbudget ? "bg-rose-500" : "bg-emerald-400"
                        }`}
                        style={{ width: `${Math.min(100, cat.percentUsed)}%` }}
                      />
                    </div>

                    <div className="flex justify-between items-center text-[10px]">
                      <span>
                        Remaining:{" "}
                        <strong
                          className={
                            cat.remaining >= 0 ? "text-emerald-400" : "text-rose-400"
                          }
                        >
                          ₹{cat.remaining.toLocaleString("en-IN")}
                        </strong>
                      </span>
                      <span>{cat.percentUsed}% utilized</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-8 text-center text-[#64748B] col-span-2">
                No budget categories configured yet for this month.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. Dynamic Expenditure Velocity Bar Chart & Synchronized Category Donut Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <ExpenditureVelocityChart
            view={timeView}
            bars={periodData?.bars || []}
            selectedDate={selectedDate}
            periodLabel={periodLabel}
            highestSpendingDay={summary?.highestSpendingDay || null}
            onHoverBar={setHoveredBar}
            onSelectDate={handleSelectBarDate}
            isLoading={isPeriodLoading}
          />
        </div>

        {/* Dynamic Category Distribution Donut Chart */}
        <div className="hud-card p-6 rounded-2xl border border-[#1F2435] space-y-4">
          <div className="pb-3 border-b border-[#1F2435] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <PieChart className="w-4 h-4 text-purple-400 shrink-0" />
                <span>CATEGORY DISTRIBUTION</span>
              </h2>
              <p
                className={`text-[11px] truncate mt-0.5 ${
                  hoveredBar ? "text-[#00F0FF] font-bold" : "text-[#94A3B8]"
                }`}
              >
                {donutSubtitle}
              </p>
            </div>
            {selectedChartCategory && (
              <button
                onClick={() => setSelectedChartCategory(null)}
                className="text-[10px] text-[#00F0FF] hover:underline cursor-pointer shrink-0"
              >
                Clear Slice
              </button>
            )}
          </div>

          <FinancialDonutChart
            distribution={donutDistribution}
            totalAmount={donutTotalAmount}
            selectedCategory={selectedChartCategory}
            onSelectCategory={(cat) => setSelectedChartCategory(cat)}
            emptyMessage={donutEmptyMsg}
          />
        </div>
      </div>

      {/* Overspending Insights Directly Below Expenditure Velocity Graph */}
      <div className="hud-card p-6 rounded-2xl border border-[#1F2435]">
        <OverspendingInsightsPanel
          insights={periodData?.overspendingInsights || []}
          periodLabel={periodLabel}
        />
      </div>

      {/* 5. Monthly Financial Report & Automated Insights (Monthly Context) */}
      {timeView === "MONTH" && report && (
        <div className="hud-card p-6 sm:p-7 rounded-2xl border border-[#00F0FF]/30 bg-[#131620]/60 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#1F2435]">
            <div>
              <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Info className="w-4 h-4 text-[#00F0FF]" />
                EXECUTIVE FINANCIAL INTELLIGENCE REPORT &mdash; {selectedMonth}
              </h2>
              <p className="text-[11px] text-[#94A3B8]">
                Audited calculations comparing {selectedMonth} with preceding period (
                {report.previousMonth})
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {report.insights.map((insight, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[#090A0F] border border-[#1F2435] flex items-start gap-3"
              >
                <div className="w-2 h-2 rounded-full bg-[#00F0FF] mt-1.5 shrink-0" />
                <span className="text-[#E2E8F0] leading-relaxed">{insight}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. Filter-Aware Transactions Ledger Table */}
      <div className="hud-card p-6 rounded-2xl border border-[#1F2435] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#1F2435]">
          <div>
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-400" />
              TRANSACTIONS LEDGER ({displayExpenses.length})
            </h2>
            <p className="text-[11px] text-[#94A3B8]">
              {timeView === "DAY"
                ? `Showing expenditures for ${periodLabel}`
                : timeView === "WEEK"
                ? `Showing expenditures for week ${periodLabel}`
                : `Canonical audit records for ${periodLabel}`}
              {effectiveCategoryFilter && effectiveCategoryFilter !== "ALL" && (
                <span className="text-[#00F0FF] ml-1.5 font-bold">
                  [{formatCategoryLabel(effectiveCategoryFilter)}]
                </span>
              )}
              {displayExpenses.length > 0 && (
                <span className="text-emerald-400 ml-2 font-bold">
                  &bull; Total: ₹{filteredLedgerTotal.toLocaleString("en-IN")}
                </span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#090A0F] border border-[#1F2435]">
              <Filter className="w-3.5 h-3.5 text-[#64748B]" />
              <select
                value={effectiveCategoryFilter || "ALL"}
                onChange={(e) => {
                  setSelectedChartCategory(null);
                  setCategoryFilter(e.target.value);
                }}
                className="bg-transparent text-white text-xs focus:outline-none cursor-pointer"
              >
                <option value="ALL" className="bg-[#090A0F] text-white">
                  All Categories
                </option>
                {ledgerCategoryOptions.map((c) => (
                  <option
                    key={c.value}
                    value={c.value}
                    className="bg-[#090A0F] text-white"
                  >
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <button
              onClick={() => {
                setExpenseToEdit(null);
                setIsExpenseModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-[#131620] border border-[#1F2435] hover:border-emerald-500 text-emerald-400 text-xs font-bold transition-all cursor-pointer flex items-center gap-1 shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Transaction</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#1F2435] text-[#64748B]">
                <th className="py-2.5 px-3">DATE</th>
                <th className="py-2.5 px-3">CATEGORY</th>
                <th className="py-2.5 px-3">DESCRIPTION</th>
                <th className="py-2.5 px-3 text-right">AMOUNT</th>
                <th className="py-2.5 px-3 text-right">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F2435]/40 text-[#94A3B8]">
              {isPeriodLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#00F0FF]">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Synchronizing ledger records...</span>
                    </div>
                  </td>
                </tr>
              ) : displayExpenses.length > 0 ? (
                displayExpenses.map((exp) => (
                  <tr
                    key={exp._id.toString()}
                    className="hover:bg-[#131620]/50 transition-colors"
                  >
                    <td className="py-2.5 px-3 font-bold text-white whitespace-nowrap">
                      {exp.targetDate}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#131620] border border-[#1F2435] text-[#00F0FF] whitespace-nowrap">
                        {formatCategoryLabel(exp.category)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-white">{exp.description}</td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-400 whitespace-nowrap">
                      ₹{exp.amount.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => {
                            setExpenseToEdit(exp);
                            setIsExpenseModalOpen(true);
                          }}
                          className="p-1 rounded text-[#64748B] hover:text-[#00F0FF] transition-colors cursor-pointer"
                          title="Edit expense"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setExpenseToDelete(exp)}
                          className="p-1 rounded text-[#64748B] hover:text-rose-400 transition-colors cursor-pointer"
                          title="Delete expense"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#64748B]">
                    No transactions recorded for {periodLabel}
                    {effectiveCategoryFilter && effectiveCategoryFilter !== "ALL"
                      ? ` in ${formatCategoryLabel(effectiveCategoryFilter)}`
                      : ""}
                    .
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODALS */}
      {/* 1. Add / Edit Expense Modal */}
      <ExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setExpenseToEdit(null);
        }}
        expenseToEdit={expenseToEdit}
        defaultTargetDate={timeView === "DAY" ? selectedDate : undefined}
        onSuccess={() => {
          invalidateFinanceQueries(queryClient);
        }}
      />

      {/* 2. Confirm Delete Modal */}
      <ConfirmDeleteModal
        isOpen={!!expenseToDelete}
        onClose={() => setExpenseToDelete(null)}
        onConfirm={() => {
          if (expenseToDelete) {
            deleteExpenseMutation.mutate(expenseToDelete._id.toString());
          }
        }}
        title="DELETE EXPENSE TRANSACTION"
        itemName={expenseToDelete?.description || "Expense"}
        description="Are you sure you want to delete this financial ledger record?"
        warningText="Deleting this transaction will update your daily protocol audit, charts, and spending reports."
        isPending={deleteExpenseMutation.isPending}
      />

      {/* 3. Monthly Budget Planning Modal */}
      {isBudgetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="w-full max-w-xl hud-card p-6 rounded-2xl border border-[#00F0FF]/30 shadow-2xl font-mono text-xs space-y-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-[#1F2435]">
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#00F0FF]" />
                CONFIGURE MONTHLY BUDGET &mdash; {selectedMonth}
              </h3>
              <button
                onClick={() => setIsBudgetModalOpen(false)}
                className="text-[#64748B] hover:text-white cursor-pointer"
              >
                &times;
              </button>
            </div>

            {/* Incomes Section */}
            <div className="space-y-3">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white uppercase text-[11px]">
                  1. Income Streams (Multiple Sources)
                </span>
                <button
                  type="button"
                  onClick={handleAddIncomeRow}
                  className="text-[#00F0FF] hover:underline text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Source
                </button>
              </div>

              <div className="space-y-2">
                {incomesForm.map((inc, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder="Source name (e.g. Salary, Freelance)"
                      value={inc.sourceName}
                      onChange={(e) => {
                        const copy = [...incomesForm];
                        copy[i].sourceName = e.target.value;
                        setIncomesForm(copy);
                      }}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-[#090A0F] border border-[#1F2435] text-white text-xs focus:border-[#00F0FF] focus:outline-none"
                    />
                    <div className="relative w-32">
                      <span className="absolute left-2.5 top-1.5 text-[#64748B]">₹</span>
                      <input
                        type="number"
                        placeholder="Amount"
                        onWheel={(e) => e.currentTarget.blur()}
                        value={inc.amount}
                        onChange={(e) => {
                          const copy = [...incomesForm];
                          copy[i].amount = parseFloat(e.target.value) || 0;
                          setIncomesForm(copy);
                        }}
                        className="w-full pl-6 pr-2 py-1.5 rounded-lg bg-[#090A0F] border border-[#1F2435] text-white text-xs focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    {incomesForm.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setIncomesForm(incomesForm.filter((_, idx) => idx !== i))}
                        className="text-[#64748B] hover:text-rose-400 p-1 cursor-pointer"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Category Budgets Section */}
            <div className="space-y-3 pt-2 border-t border-[#1F2435]">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white uppercase text-[11px]">
                  2. Category Budget Allocations
                </span>
                <button
                  type="button"
                  onClick={handleAddCategoryRow}
                  className="text-[#00F0FF] hover:underline text-[10px] flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add Category
                </button>
              </div>

              <div className="space-y-2">
                <datalist id="standard-budget-categories">
                  {STANDARD_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label} (Default: ₹{c.defaultBudget.toLocaleString("en-IN")})
                    </option>
                  ))}
                </datalist>

                {categoriesForm.map((cat, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className="flex-1 flex flex-col">
                      <input
                        type="text"
                        list="standard-budget-categories"
                        placeholder="Category (e.g. FOOD, RENT, ELECTRICITY_BILL)"
                        value={cat.categoryName}
                        onChange={(e) => {
                          const copy = [...categoriesForm];
                          copy[i].categoryName = e.target.value.toUpperCase();
                          setCategoriesForm(copy);
                        }}
                        className="w-full px-3 py-1.5 rounded-lg bg-[#090A0F] border border-[#1F2435] text-white text-xs focus:border-[#00F0FF] focus:outline-none"
                      />
                      {cat.categoryName && (
                        <span className="text-[10px] text-[#64748B] mt-0.5 pl-1">
                          {formatCategoryLabel(cat.categoryName)}
                        </span>
                      )}
                    </div>
                    <div className="relative w-32 shrink-0">
                      <span className="absolute left-2.5 top-1.5 text-[#64748B]">₹</span>
                      <input
                        type="number"
                        placeholder="Limit"
                        onWheel={(e) => e.currentTarget.blur()}
                        value={cat.allocatedAmount}
                        onChange={(e) => {
                          const copy = [...categoriesForm];
                          copy[i].allocatedAmount = parseFloat(e.target.value) || 0;
                          setCategoriesForm(copy);
                        }}
                        className="w-full pl-6 pr-2 py-1.5 rounded-lg bg-[#090A0F] border border-[#1F2435] text-white text-xs focus:border-[#00F0FF] focus:outline-none"
                      />
                    </div>
                    {categoriesForm.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setCategoriesForm(categoriesForm.filter((_, idx) => idx !== i))
                        }
                        className="text-[#64748B] hover:text-rose-400 p-1 cursor-pointer shrink-0"
                      >
                        &times;
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Savings Target Section */}
            <div className="pt-2 border-t border-[#1F2435]">
              <label className="block text-[#94A3B8] mb-1">Monthly Savings Target (₹)</label>
              <input
                type="number"
                onWheel={(e) => e.currentTarget.blur()}
                value={savingsTargetForm}
                onChange={(e) => setSavingsTargetForm(parseFloat(e.target.value) || 0)}
                className="w-full px-4 py-2 rounded-lg bg-[#090A0F] border border-[#1F2435] text-white text-xs focus:border-[#00F0FF] focus:outline-none"
              />
            </div>

            <div className="pt-3 border-t border-[#1F2435] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsBudgetModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#090A0F] border border-[#1F2435] text-[#94A3B8] hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saveBudgetMutation.isPending}
                onClick={() =>
                  saveBudgetMutation.mutate({
                    month: selectedMonth,
                    incomes: incomesForm.filter(
                      (inc) => inc.sourceName.trim() && inc.amount > 0
                    ),
                    categoryBudgets: categoriesForm.filter(
                      (cat) => cat.categoryName.trim() && cat.allocatedAmount > 0
                    ),
                    savingsTarget: savingsTargetForm,
                    notes: budgetNotesForm,
                  })
                }
                className="px-5 py-2 rounded-lg bg-[#00F0FF] text-[#090A0F] font-bold hover:bg-[#00F0FF]/90 transition-all cursor-pointer disabled:opacity-50"
              >
                {saveBudgetMutation.isPending ? "Saving..." : "Save Monthly Plan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
