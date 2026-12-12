import { Types } from "mongoose";
import dbConnect from "@/lib/db";
import Expense, { IExpense } from "@/models/Expense";
import { BudgetService } from "./budget.service";
import { formatCategoryLabel } from "../constants/categories";
import { CacheService } from "@/lib/cache.service";
import {
  type FinanceTimeView,
  addDays,
  formatDisplayDate,
  formatMonthLabel,
  formatShortDate,
  getDaysInMonth,
  getHourInTimezone,
  getMonthRange,
  getTodayInTimezone,
  getWeekRange,
  getWeekdayShort,
} from "../utils/date";

export interface CategoryDistributionItem {
  category: string;
  amount: number;
  percentage: number;
}

export interface ExpenditureBarItem {
  key: string;
  date: string;
  label: string;
  shortLabel: string;
  amount: number;
  transactionCount: number;
  categoryDistribution: CategoryDistributionItem[];
}

export interface OverspendingInsightItem {
  id: string;
  severity: "CRITICAL" | "WARNING" | "INFO" | "HEALTHY";
  title: string;
  message: string;
  category?: string;
  excessAmount?: number;
}

export interface PeriodAnalyticsData {
  view: FinanceTimeView;
  timezone: string;
  startDate: string;
  endDate: string;
  anchorDate: string;
  month: string;
  periodLabel: string;
  summary: {
    totalExpenses: number;
    transactionCount: number;
    dailyAverage: number;
    highestExpense: {
      amount: number;
      category: string;
      description: string;
      targetDate: string;
    } | null;
    highestSpendingDay: { date: string; amount: number } | null;
    highestCategory: { category: string; label: string; amount: number } | null;
    previousWeekTotal: number | null;
    weekOverWeekDelta: number | null;
    weekOverWeekPercent: number | null;
  };
  bars: ExpenditureBarItem[];
  categoryDistribution: CategoryDistributionItem[];
  overspendingInsights: OverspendingInsightItem[];
  transactions: IExpense[];
  monthlyOverview: FinancialOverviewData | null;
}

export interface CategoryComparison {
  category: string;
  budgeted: number;
  actual: number;
  remaining: number;
  percentUsed: number;
  isOverbudget: boolean;
}

export interface FinancialOverviewData {
  month: string;
  totalIncome: number;
  totalExpenses: number;
  netSavings: number;
  savingsRate: number; // percentage
  totalBudget: number;
  remainingBudget: number;
  budgetUtilization: number; // percentage
  savingsTarget: number;
  categories: CategoryComparison[];
  highestSpendingCategory: { name: string; amount: number } | null;
  incomesCount: number;
}

export interface SpendingAnalyticsData {
  month: string;
  dailySpending: { date: string; day: number; amount: number }[];
  weeklySpending: { weekLabel: string; amount: number }[];
  categoryDistribution: { category: string; amount: number; percentage: number }[];
  highestSpendingDay: { date: string; amount: number } | null;
}

export interface MonthlyFinancialReportData {
  month: string;
  previousMonth: string;
  current: FinancialOverviewData;
  previous: FinancialOverviewData | null;
  deltas: {
    expenseChange: number; // current - prev
    savingsChange: number;
    savingsRateChange: number;
  };
  insights: string[];
}

export class FinancialAnalyticsService {
  /**
   * Builds a sorted CategoryDistributionItem array from a category->amount map.
   */
  private static buildCategoryDistribution(
    catMap: Map<string, number>,
    totalSpent: number
  ): CategoryDistributionItem[] {
    return Array.from(catMap.entries())
      .filter(([, amount]) => amount > 0)
      .map(([category, amount]) => ({
        category,
        amount,
        percentage:
          totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);
  }

  /**
   * Calculates previous YYYY-MM string (e.g., "2026-11" -> "2026-10")
   */
  static getPreviousMonth(month: string): string {
    const [yearStr, monthStr] = month.split("-");
    let y = parseInt(yearStr, 10);
    let m = parseInt(monthStr, 10) - 1;
    if (m === 0) {
      m = 12;
      y -= 1;
    }
    return `${y}-${String(m).padStart(2, "0")}`;
  }

  /**
   * Computes the complete financial overview for the month
   */
  static async getMonthlyOverview(
    userId: string | Types.ObjectId,
    month: string // "YYYY-MM"
  ): Promise<FinancialOverviewData> {
    const userObjId = typeof userId === "string" ? new Types.ObjectId(userId) : userId;
    const cacheKey = CacheService.keys.financeOverview(userObjId.toString(), month);

    return CacheService.getOrSet(cacheKey, async () => {
      await dbConnect();

      const [budget, monthExpenses] = await Promise.all([
      BudgetService.getOrCreateBudget(userObjId, month),
      Expense.find({
        userId: userObjId,
        targetDate: { $regex: new RegExp(`^${month}`) },
      }).lean(),
    ]);

    // 1. Total Actual Income from configured budget income sources
    const totalIncome = (budget.incomes || []).reduce((sum, inc) => sum + (inc.amount || 0), 0);

    // 2. Total Actual Expenses from canonical Expense collection
    const actualExpenseMap = new Map<string, number>();
    let totalExpenses = 0;

    for (const exp of monthExpenses) {
      const amt = exp.amount || 0;
      totalExpenses += amt;
      const cat = (exp.category || "MISCELLANEOUS").trim().toUpperCase();
      actualExpenseMap.set(cat, (actualExpenseMap.get(cat) || 0) + amt);
    }

    // 3. Category comparison
    const categories: CategoryComparison[] = [];
    const processedCats = new Set<string>();
    let totalBudget = 0;

    for (const cb of budget.categoryBudgets || []) {
      const catName = cb.categoryName.trim().toUpperCase();
      processedCats.add(catName);
      const budgeted = cb.allocatedAmount || 0;
      totalBudget += budgeted;
      const actual = actualExpenseMap.get(catName) || 0;
      const remaining = budgeted - actual;
      const percentUsed = budgeted > 0 ? Math.round((actual / budgeted) * 100) : actual > 0 ? 100 : 0;

      categories.push({
        category: cb.categoryName,
        budgeted,
        actual,
        remaining,
        percentUsed,
        isOverbudget: actual > budgeted,
      });
    }

    // Include any categories that were spent on but not explicitly in budget
    for (const [catName, actual] of actualExpenseMap.entries()) {
      if (!processedCats.has(catName)) {
        categories.push({
          category: catName,
          budgeted: 0,
          actual,
          remaining: -actual,
          percentUsed: 100,
          isOverbudget: true,
        });
      }
    }

    // Sort categories by actual spent descending
    categories.sort((a, b) => b.actual - a.actual);

    // 4. Savings calculations
    const netSavings = totalIncome - totalExpenses;
    const savingsRate =
      totalIncome > 0
        ? Math.round((netSavings / totalIncome) * 1000) / 10
        : 0;

    const remainingBudget = totalBudget - totalExpenses;
    const budgetUtilization =
      totalBudget > 0
        ? Math.round((totalExpenses / totalBudget) * 1000) / 10
        : 0;

    const highestSpendingCategory =
      categories.length > 0 && categories[0].actual > 0
        ? { name: formatCategoryLabel(categories[0].category), amount: categories[0].actual }
        : null;

    return {
      month,
      totalIncome,
      totalExpenses,
      netSavings,
      savingsRate,
      totalBudget,
      remainingBudget,
      budgetUtilization,
      savingsTarget: budget.savingsTarget || 0,
      categories,
      highestSpendingCategory,
      incomesCount: (budget.incomes || []).length,
    };
  }, 600);
}

  /**
   * Generates daily and weekly spending trends and category distribution
   */
  static async getSpendingAnalytics(
    userId: string | Types.ObjectId,
    month: string
  ): Promise<SpendingAnalyticsData> {
    const userObjId = typeof userId === "string" ? new Types.ObjectId(userId) : userId;
    const cacheKey = CacheService.keys.financeAnalytics(userObjId.toString(), month);

    return CacheService.getOrSet(cacheKey, async () => {
      await dbConnect();

      const expenses = await Expense.find({
        userId: userObjId,
        targetDate: { $regex: new RegExp(`^${month}`) },
      })
        .sort({ targetDate: 1 })
        .lean();

    // Days in month
    const [yearStr, monthStr] = month.split("-");
    const y = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const daysInMonth = new Date(y, m, 0).getDate();

    const dailyMap = new Map<number, number>();
    for (let d = 1; d <= daysInMonth; d++) {
      dailyMap.set(d, 0);
    }

    const catMap = new Map<string, number>();
    let highestSpendingDay: { date: string; amount: number } | null = null;
    let totalSpent = 0;

    for (const exp of expenses) {
      const dayNum = parseInt(exp.targetDate.slice(8, 10), 10);
      const currentDayTotal = (dailyMap.get(dayNum) || 0) + exp.amount;
      dailyMap.set(dayNum, currentDayTotal);

      const cat = (exp.category || "MISCELLANEOUS").trim().toUpperCase();
      catMap.set(cat, (catMap.get(cat) || 0) + exp.amount);

      totalSpent += exp.amount;

      if (!highestSpendingDay || currentDayTotal > highestSpendingDay.amount) {
        highestSpendingDay = { date: exp.targetDate, amount: currentDayTotal };
      }
    }

    const dailySpending = Array.from(dailyMap.entries()).map(([day, amount]) => ({
      date: `${month}-${String(day).padStart(2, "0")}`,
      day,
      amount,
    }));

    // Weekly breakdown (5 calendar-aligned buckets)
    let w1 = 0,
      w2 = 0,
      w3 = 0,
      w4 = 0,
      w5 = 0;
    for (const d of dailySpending) {
      if (d.day <= 7) w1 += d.amount;
      else if (d.day <= 14) w2 += d.amount;
      else if (d.day <= 21) w3 += d.amount;
      else if (d.day <= 28) w4 += d.amount;
      else w5 += d.amount;
    }

    const weeklySpending = [
      { weekLabel: "Week 1 (1-7)", amount: w1 },
      { weekLabel: "Week 2 (8-14)", amount: w2 },
      { weekLabel: "Week 3 (15-21)", amount: w3 },
      { weekLabel: "Week 4 (22-28)", amount: w4 },
      { weekLabel: "Week 5 (29-End)", amount: w5 },
    ];

    const categoryDistribution = Array.from(catMap.entries())
      .map(([category, amount]) => ({
        category,
        amount,
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    return {
      month,
      dailySpending,
      weeklySpending,
      categoryDistribution,
      highestSpendingDay,
    };
  }, 600);
}

  /**
   * Generates comprehensive monthly financial report with comparative month-over-month insights
   */
  static async getMonthlyReport(
    userId: string | Types.ObjectId,
    month: string
  ): Promise<MonthlyFinancialReportData> {
    const userObjId = typeof userId === "string" ? new Types.ObjectId(userId) : userId;
    const cacheKey = CacheService.keys.financeReport(userObjId.toString(), month);

    return CacheService.getOrSet(cacheKey, async () => {
      const prevMonth = this.getPreviousMonth(month);

      const [current, previous] = await Promise.all([
        this.getMonthlyOverview(userObjId, month),
        this.getMonthlyOverview(userObjId, prevMonth).catch(() => null),
      ]);

      const deltas = {
        expenseChange: previous ? current.totalExpenses - previous.totalExpenses : 0,
        savingsChange: previous ? current.netSavings - previous.netSavings : 0,
        savingsRateChange: previous
          ? Math.round((current.savingsRate - previous.savingsRate) * 10) / 10
          : 0,
      };

      const insights: string[] = [];

      // Savings insight
      if (current.netSavings >= 0) {
        insights.push(
          `Positive Net Savings: You preserved ₹${current.netSavings.toLocaleString("en-IN")} this month (${current.savingsRate}% savings rate).`
        );
      } else {
        insights.push(
          `Negative Savings Warning: Expenditures exceeded total income by ₹${Math.abs(current.netSavings).toLocaleString("en-IN")}.`
        );
      }

      // Budget adherence insight
      const adheredCount = current.categories.filter((c) => !c.isOverbudget).length;
      const totalCount = current.categories.length;
      if (totalCount > 0) {
        insights.push(
          `Budget Adherence: You stayed within ${adheredCount} of ${totalCount} category allocations (${Math.round((adheredCount / totalCount) * 100)}% adherence rate).`
        );
      }

      // Comparative insight
      if (previous && previous.totalExpenses > 0) {
        if (deltas.expenseChange > 0) {
          insights.push(
            `Spending Trend: You spent ₹${deltas.expenseChange.toLocaleString("en-IN")} more overall compared to ${prevMonth}.`
          );
        } else if (deltas.expenseChange < 0) {
          insights.push(
            `Savings Discipline: You reduced overall expenditures by ₹${Math.abs(deltas.expenseChange).toLocaleString("en-IN")} compared to ${prevMonth}.`
          );
        }
      }

      // Highest category insight
      if (current.highestSpendingCategory) {
        insights.push(
          `Primary Capital Drain: ${current.highestSpendingCategory.name} accounted for ₹${current.highestSpendingCategory.amount.toLocaleString("en-IN")} of total spending.`
        );
      }

      return {
        month,
        previousMonth: prevMonth,
        current,
        previous,
        deltas,
        insights,
      };
    }, 600);
  }

  /**
   * Single canonical aggregation endpoint powering DAY, WEEK, and MONTH views.
   * Ensures KPIs, Expenditure Velocity Chart, Category Donut, Overspending Insights,
   * and Transactions Ledger are always derived from the exact same canonical Expense records.
   */
  static async getPeriodAnalytics(
    userId: string | Types.ObjectId,
    options: {
      view: FinanceTimeView;
      date?: string;
      month?: string;
      timezone?: string;
    }
  ): Promise<PeriodAnalyticsData> {
    const userObjId = typeof userId === "string" ? new Types.ObjectId(userId) : userId;
    const timezone = options.timezone || "UTC";
    const todayStr = getTodayInTimezone(timezone);
    const view: FinanceTimeView = options.view || "MONTH";

    const anchorDate =
      options.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)
        ? options.date
        : todayStr;

    const month =
      options.month && /^\d{4}-\d{2}$/.test(options.month)
        ? options.month
        : anchorDate.slice(0, 7);

    let startDate = anchorDate;
    let endDate = anchorDate;
    let periodLabel = formatDisplayDate(anchorDate);
    let budgetMonth = anchorDate.slice(0, 7);

    if (view === "WEEK") {
      const week = getWeekRange(anchorDate);
      startDate = week.startDate;
      endDate = week.endDate;
      periodLabel = week.label;
      // Use Thursday (index 3) of the week as the representative month for budget pacing
      budgetMonth = week.days[3].slice(0, 7);
    } else if (view === "MONTH") {
      const monthRange = getMonthRange(month);
      startDate = monthRange.startDate;
      endDate = monthRange.endDate;
      periodLabel = formatMonthLabel(month);
      budgetMonth = month;
    }

    const cacheKey = CacheService.keys.financePeriod(
      userObjId.toString(),
      view,
      `${startDate}:${endDate}:${budgetMonth}:${timezone}`
    );

    return CacheService.getOrSet(cacheKey, async () => {
      await dbConnect();

      const prevWeekStart = addDays(startDate, -7);
      const prevWeekEnd = addDays(endDate, -7);

      const [expenses, budget, prevWeekExpenses, monthlyOverview] = await Promise.all([
        Expense.find({
          userId: userObjId,
          targetDate: { $gte: startDate, $lte: endDate },
        })
          .sort({ targetDate: -1, createdAt: -1 })
          .lean(),
        BudgetService.getOrCreateBudget(userObjId, budgetMonth),
        view === "WEEK"
          ? Expense.find({
              userId: userObjId,
              targetDate: { $gte: prevWeekStart, $lte: prevWeekEnd },
            }).lean()
          : Promise.resolve([]),
        view === "MONTH"
          ? this.getMonthlyOverview(userObjId, month)
          : Promise.resolve(null),
      ]);

      const typedExpenses = expenses as unknown as IExpense[];

      // Overall period totals & category map
      let totalExpenses = 0;
      const periodCatMap = new Map<string, number>();
      let highestExpense: PeriodAnalyticsData["summary"]["highestExpense"] = null;

      // Grouping maps for bars
      const dayGroups = new Map<
        string,
        { amount: number; count: number; cats: Map<string, number> }
      >();
      const hourGroups = new Map<
        number,
        { amount: number; count: number; cats: Map<string, number> }
      >();

      for (const exp of typedExpenses) {
        const amt = exp.amount || 0;
        const cat = (exp.category || "MISCELLANEOUS").trim().toUpperCase();
        totalExpenses += amt;
        periodCatMap.set(cat, (periodCatMap.get(cat) || 0) + amt);

        if (!highestExpense || amt > highestExpense.amount) {
          highestExpense = {
            amount: amt,
            category: cat,
            description: exp.description,
            targetDate: exp.targetDate,
          };
        }

        // Day grouping
        if (!dayGroups.has(exp.targetDate)) {
          dayGroups.set(exp.targetDate, {
            amount: 0,
            count: 0,
            cats: new Map<string, number>(),
          });
        }
        const dGroup = dayGroups.get(exp.targetDate)!;
        dGroup.amount += amt;
        dGroup.count += 1;
        dGroup.cats.set(cat, (dGroup.cats.get(cat) || 0) + amt);

        // Hour grouping (for DAY view using actual createdAt timestamp)
        if (view === "DAY") {
          const hr = exp.createdAt
            ? getHourInTimezone(exp.createdAt, timezone)
            : 12;
          if (!hourGroups.has(hr)) {
            hourGroups.set(hr, {
              amount: 0,
              count: 0,
              cats: new Map<string, number>(),
            });
          }
          const hGroup = hourGroups.get(hr)!;
          hGroup.amount += amt;
          hGroup.count += 1;
          hGroup.cats.set(cat, (hGroup.cats.get(cat) || 0) + amt);
        }
      }

      const categoryDistribution = this.buildCategoryDistribution(
        periodCatMap,
        totalExpenses
      );

      const highestCategory =
        categoryDistribution.length > 0
          ? {
              category: categoryDistribution[0].category,
              label: formatCategoryLabel(categoryDistribution[0].category),
              amount: categoryDistribution[0].amount,
            }
          : null;

      // Build bars cleanly based on view
      const bars: ExpenditureBarItem[] = [];
      let highestSpendingDay: { date: string; amount: number } | null = null;

      if (view === "DAY") {
        for (let hr = 0; hr < 24; hr++) {
          const hrStr = String(hr).padStart(2, "0");
          const g = hourGroups.get(hr);
          const amount = g?.amount || 0;
          bars.push({
            key: `hr-${hrStr}`,
            date: anchorDate,
            label: `${formatDisplayDate(anchorDate)} · ${hrStr}:00–${hrStr}:59`,
            shortLabel: hr % 3 === 0 ? `${hrStr}h` : "",
            amount,
            transactionCount: g?.count || 0,
            categoryDistribution: g
              ? this.buildCategoryDistribution(g.cats, amount)
              : [],
          });
        }
        if (totalExpenses > 0) {
          highestSpendingDay = { date: anchorDate, amount: totalExpenses };
        }
      } else {
        const calendarDays =
          view === "WEEK"
            ? getWeekRange(anchorDate).days
            : getMonthRange(month).days;

        for (const dayStr of calendarDays) {
          const g = dayGroups.get(dayStr);
          const amount = g?.amount || 0;
          const dayNum = parseInt(dayStr.slice(8, 10), 10);

          if (amount > 0 && (!highestSpendingDay || amount > highestSpendingDay.amount)) {
            highestSpendingDay = { date: dayStr, amount };
          }

          bars.push({
            key: dayStr,
            date: dayStr,
            label:
              view === "WEEK"
                ? `${getWeekdayShort(dayStr)}, ${formatDisplayDate(dayStr)}`
                : formatDisplayDate(dayStr),
            shortLabel:
              view === "WEEK"
                ? `${getWeekdayShort(dayStr)} ${dayNum}`
                : String(dayNum),
            amount,
            transactionCount: g?.count || 0,
            categoryDistribution: g
              ? this.buildCategoryDistribution(g.cats, amount)
              : [],
          });
        }
      }

      // Daily average & week-over-week metrics
      const daysInPeriod =
        view === "DAY"
          ? 1
          : view === "WEEK"
          ? 7
          : getDaysInMonth(month);
      const dailyAverage =
        daysInPeriod > 0 ? Math.round(totalExpenses / daysInPeriod) : 0;

      let previousWeekTotal: number | null = null;
      let weekOverWeekDelta: number | null = null;
      let weekOverWeekPercent: number | null = null;

      if (view === "WEEK" && prevWeekExpenses.length > 0) {
        previousWeekTotal = prevWeekExpenses.reduce(
          (sum, e) => sum + (e.amount || 0),
          0
        );
        weekOverWeekDelta = totalExpenses - previousWeekTotal;
        weekOverWeekPercent =
          previousWeekTotal > 0
            ? Math.round((weekOverWeekDelta / previousWeekTotal) * 1000) / 10
            : null;
      }

      // Period-accurate overspending insights (never misapplying full monthly budget as daily/weekly limit)
      const overspendingInsights: OverspendingInsightItem[] = [];
      const daysInBudgetMonth = getDaysInMonth(budgetMonth);

      if (view === "MONTH" && monthlyOverview) {
        if (
          monthlyOverview.totalBudget > 0 &&
          monthlyOverview.totalExpenses > monthlyOverview.totalBudget
        ) {
          const excess = monthlyOverview.totalExpenses - monthlyOverview.totalBudget;
          overspendingInsights.push({
            id: "monthly-total-excess",
            severity: "CRITICAL",
            title: "TOTAL MONTHLY BUDGET EXCEEDED",
            message: `Spent ₹${monthlyOverview.totalExpenses.toLocaleString("en-IN")} against ₹${monthlyOverview.totalBudget.toLocaleString("en-IN")} allocated (+₹${excess.toLocaleString("en-IN")} excess).`,
            excessAmount: excess,
          });
        }

        for (const cat of monthlyOverview.categories) {
          if (cat.budgeted <= 0) continue; // Only evaluate categories with configured budgets
          const label = formatCategoryLabel(cat.category);
          if (cat.isOverbudget) {
            const excess = cat.actual - cat.budgeted;
            overspendingInsights.push({
              id: `cat-over-${cat.category}`,
              severity: "CRITICAL",
              category: cat.category,
              title: `${label} Budget Exceeded`,
              message: `${label} budget exceeded by ₹${excess.toLocaleString("en-IN")} (₹${cat.actual.toLocaleString("en-IN")} / ₹${cat.budgeted.toLocaleString("en-IN")}, ${cat.percentUsed}% used).`,
              excessAmount: excess,
            });
          } else if (cat.percentUsed >= 80) {
            overspendingInsights.push({
              id: `cat-near-${cat.category}`,
              severity: "WARNING",
              category: cat.category,
              title: `${label} Approaching Limit`,
              message: `${label} is at ${cat.percentUsed}% of your monthly budget with ₹${cat.remaining.toLocaleString("en-IN")} remaining.`,
            });
          }
        }

        if (overspendingInsights.length === 0) {
          overspendingInsights.push({
            id: "monthly-healthy",
            severity: "HEALTHY",
            title: "Disciplined Capital Deployment",
            message:
              totalExpenses > 0
                ? "All budgeted expense categories are strictly within monthly allocations."
                : `No expenses recorded yet for ${periodLabel}.`,
          });
        }
      } else if (view === "WEEK") {
        // Week-over-week insight (only if previous week had recorded data)
        if (previousWeekTotal !== null && weekOverWeekPercent !== null) {
          if (weekOverWeekDelta! > 0) {
            overspendingInsights.push({
              id: "wow-increase",
              severity: "WARNING",
              title: "Weekly Spending Trend Up",
              message: `Your spending this week (₹${totalExpenses.toLocaleString("en-IN")}) is ${weekOverWeekPercent}% higher (+₹${weekOverWeekDelta!.toLocaleString("en-IN")}) than the previous week (₹${previousWeekTotal.toLocaleString("en-IN")}).`,
            });
          } else if (weekOverWeekDelta! < 0) {
            overspendingInsights.push({
              id: "wow-decrease",
              severity: "HEALTHY",
              title: "Weekly Spending Reduced",
              message: `You spent ${Math.abs(weekOverWeekPercent)}% less (-₹${Math.abs(weekOverWeekDelta!).toLocaleString("en-IN")}) this week compared to last week (₹${previousWeekTotal.toLocaleString("en-IN")}).`,
            });
          }
        }

        // Compare budgeted categories against prorated weekly share (allocated * 7 / daysInBudgetMonth)
        const budgetMap = new Map<string, number>();
        for (const cb of budget.categoryBudgets || []) {
          if ((cb.allocatedAmount || 0) > 0) {
            budgetMap.set(cb.categoryName.trim().toUpperCase(), cb.allocatedAmount);
          }
        }

        for (const cat of categoryDistribution) {
          const monthlyLimit = budgetMap.get(cat.category);
          if (!monthlyLimit) continue; // Do not declare unbudgeted categories overspent
          const weeklyPace = Math.round((monthlyLimit * 7) / daysInBudgetMonth);
          const label = formatCategoryLabel(cat.category);
          if (cat.amount > weeklyPace && weeklyPace > 0) {
            overspendingInsights.push({
              id: `week-pace-${cat.category}`,
              severity: "WARNING",
              category: cat.category,
              title: `${label} Above Weekly Pace`,
              message: `Spent ₹${cat.amount.toLocaleString("en-IN")} on ${label} this week (prorated weekly pace: ₹${weeklyPace.toLocaleString("en-IN")} from your ₹${monthlyLimit.toLocaleString("en-IN")} monthly budget).`,
              excessAmount: cat.amount - weeklyPace,
            });
          }
        }

        if (overspendingInsights.length === 0) {
          overspendingInsights.push({
            id: "week-neutral",
            severity: totalExpenses > 0 ? "HEALTHY" : "INFO",
            title: totalExpenses > 0 ? "Weekly Pace On Track" : "Quiet Week",
            message:
              totalExpenses > 0
                ? `Weekly spending of ₹${totalExpenses.toLocaleString("en-IN")} (avg ₹${dailyAverage.toLocaleString("en-IN")}/day) is tracking within your prorated monthly budget pace.`
                : `No expenses recorded for ${periodLabel}.`,
          });
        }
      } else {
        // DAY view insights
        if (totalExpenses === 0) {
          overspendingInsights.push({
            id: "day-zero",
            severity: "INFO",
            title: "Zero Spend Day",
            message: `No expenses recorded on ${periodLabel}.`,
          });
        } else {
          if (highestExpense) {
            overspendingInsights.push({
              id: "day-top-tx",
              severity: "INFO",
              title: "Largest Daily Outflow",
              message: `Highest transaction on ${periodLabel}: ₹${highestExpense.amount.toLocaleString("en-IN")} for ${highestExpense.description} (${formatCategoryLabel(highestExpense.category)}).`,
            });
          }

          const budgetMap = new Map<string, number>();
          for (const cb of budget.categoryBudgets || []) {
            if ((cb.allocatedAmount || 0) > 0) {
              budgetMap.set(cb.categoryName.trim().toUpperCase(), cb.allocatedAmount);
            }
          }

          for (const cat of categoryDistribution) {
            const monthlyLimit = budgetMap.get(cat.category);
            if (!monthlyLimit) continue;
            const dailyPace = Math.round(monthlyLimit / daysInBudgetMonth);
            const label = formatCategoryLabel(cat.category);
            if (cat.amount > monthlyLimit) {
              overspendingInsights.push({
                id: `day-monthly-breach-${cat.category}`,
                severity: "CRITICAL",
                category: cat.category,
                title: `${label} Single-Day Heavy Spend`,
                message: `₹${cat.amount.toLocaleString("en-IN")} spent on ${label} already exceeds your full ₹${monthlyLimit.toLocaleString("en-IN")} monthly allocation.`,
                excessAmount: cat.amount - monthlyLimit,
              });
            } else if (cat.amount > dailyPace * 2 && dailyPace > 0) {
              overspendingInsights.push({
                id: `day-pace-${cat.category}`,
                severity: "INFO",
                category: cat.category,
                title: `${label} Daily Concentration`,
                message: `₹${cat.amount.toLocaleString("en-IN")} logged on ${label} today (monthly allocation: ₹${monthlyLimit.toLocaleString("en-IN")}, daily average pace: ₹${dailyPace.toLocaleString("en-IN")}).`,
              });
            }
          }
        }
      }

      return {
        view,
        timezone,
        startDate,
        endDate,
        anchorDate,
        month: budgetMonth,
        periodLabel,
        summary: {
          totalExpenses,
          transactionCount: typedExpenses.length,
          dailyAverage,
          highestExpense,
          highestSpendingDay,
          highestCategory,
          previousWeekTotal,
          weekOverWeekDelta,
          weekOverWeekPercent,
        },
        bars,
        categoryDistribution,
        overspendingInsights,
        transactions: typedExpenses,
        monthlyOverview,
      };
    }, 600);
  }
}
