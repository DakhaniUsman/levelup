import type { QueryClient } from "@tanstack/react-query";
import type { FinanceTimeView } from "../utils/date";

/**
 * Centralized TanStack Query key factory for Financial Intelligence and Dashboard sync.
 */
export const FINANCE_QUERY_KEYS = {
  period: (view: FinanceTimeView, anchor: string) =>
    ["finance", "period", view, anchor] as const,
  overview: (month: string) => ["financial-overview", month] as const,
  analytics: (month: string) => ["spending-trends", month] as const,
  report: (month: string) => ["financial-report", month] as const,
  budget: (month: string) => ["monthly-budget", month] as const,
  expenses: () => ["expenses"] as const,
  expensesToday: () => ["expenses-today"] as const,
};

/**
 * Invalidates every finance, expense, protocol, and dashboard query across the app
 * so mutations on Dashboard (ExpenseModal) and Finance (/finance) stay 100% synchronized.
 */
export function invalidateFinanceQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: ["finance"] });
  queryClient.invalidateQueries({ queryKey: ["financial-overview"] });
  queryClient.invalidateQueries({ queryKey: ["spending-trends"] });
  queryClient.invalidateQueries({ queryKey: ["financial-report"] });
  queryClient.invalidateQueries({ queryKey: ["monthly-budget"] });
  queryClient.invalidateQueries({ queryKey: ["expenses"] });
  queryClient.invalidateQueries({ queryKey: ["expenses-today"] });
  queryClient.invalidateQueries({ queryKey: ["daily-protocol"] });
  queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
}
