import { NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import dbConnect from "@/lib/db";
import UserProfile from "@/models/UserProfile";
import { FinancialAnalyticsService } from "@/features/finance/services/financial-analytics.service";
import { getTodayInTimezone } from "@/features/finance/utils/date";
import { successResponse, errorResponse, handleApiError } from "@/lib/api-response";

const PeriodQuerySchema = z.object({
  view: z.enum(["DAY", "WEEK", "MONTH"]).default("MONTH"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return errorResponse("Unauthenticated session", "UNAUTHORIZED", 401);
    }

    await dbConnect();
    const profile = await UserProfile.findOne({ userId: session.userId }).lean();
    const timezone = profile?.timezone || "UTC";
    const todayStr = getTodayInTimezone(timezone);

    const { searchParams } = new URL(req.url);
    const parsed = PeriodQuerySchema.parse({
      view: searchParams.get("view") || "MONTH",
      date: searchParams.get("date") || undefined,
      month: searchParams.get("month") || undefined,
    });

    const data = await FinancialAnalyticsService.getPeriodAnalytics(session.userId, {
      view: parsed.view,
      date: parsed.date || todayStr,
      month: parsed.month || (parsed.date ? parsed.date.slice(0, 7) : todayStr.slice(0, 7)),
      timezone,
    });

    return successResponse(
      data,
      `Financial period analytics (${parsed.view}) retrieved successfully`
    );
  } catch (error) {
    return handleApiError(error);
  }
}
