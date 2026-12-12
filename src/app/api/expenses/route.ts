import { NextRequest } from "next/server";
import { getSession } from "@/lib/session";
import dbConnect from "@/lib/db";
import Expense from "@/models/Expense";
import UserProfile from "@/models/UserProfile";
import { ProtocolService } from "@/features/protocol/services/protocol.service";
import { CacheService } from "@/lib/cache.service";
import { successResponse, errorResponse, handleApiError } from "@/lib/api-response";
import { z } from "zod";

const CreateExpenseSchema = z.object({
  amount: z.number().positive("Amount must be greater than 0"),
  category: z.string().min(1, "Category is required").max(50),
  description: z.string().min(1, "Description is required").max(250),
  targetDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "targetDate must be in YYYY-MM-DD format")
    .optional(),
});

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return errorResponse("Unauthenticated session", "UNAUTHORIZED", 401);
    }

    await dbConnect();
    const profile = await UserProfile.findOne({ userId: session.userId });
    const timezone = profile?.timezone || "UTC";

    const { searchParams } = new URL(req.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const month = searchParams.get("month");
    const category = searchParams.get("category");
    const targetDateParam = searchParams.get("targetDate");

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const query: Record<string, any> = { userId: session.userId };

    let resolvedTargetDate: string | undefined;

    if (startDate && endDate) {
      query.targetDate = { $gte: startDate, $lte: endDate };
    } else if (month) {
      query.targetDate = { $regex: new RegExp(`^${escapeRegex(month)}`) };
    } else {
      resolvedTargetDate = targetDateParam || ProtocolService.getTodayDateString(timezone);
      query.targetDate = resolvedTargetDate;
    }

    if (category && category.trim().toUpperCase() !== "ALL") {
      query.category = {
        $regex: new RegExp(`^${escapeRegex(category.trim())}$`, "i"),
      };
    }

    const expenses = await Expense.find(query)
      .sort({ targetDate: -1, createdAt: -1 })
      .lean();

    const totalSpent = expenses.reduce((sum, item) => sum + (item.amount || 0), 0);

    return successResponse(
      {
        expenses,
        totalSpent,
        count: expenses.length,
        targetDate: resolvedTargetDate,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        month: month || undefined,
        timezone,
      },
      "Expenses retrieved successfully"
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session?.userId) {
      return errorResponse("Unauthenticated session", "UNAUTHORIZED", 401);
    }

    await dbConnect();
    const profile = await UserProfile.findOne({ userId: session.userId });
    const timezone = profile?.timezone || "UTC";

    const body = await req.json();
    const validated = CreateExpenseSchema.parse(body);

    const targetDate = validated.targetDate || ProtocolService.getTodayDateString(timezone);

    const expense = await Expense.create({
      userId: session.userId,
      amount: validated.amount,
      category: validated.category,
      description: validated.description,
      targetDate,
    });

    // Refresh protocol financial sphere
    await ProtocolService.syncExpenseAudit(session.userId, timezone);

    // Invalidate finance and dashboard caches
    await CacheService.invalidateFinance(session.userId);

    return successResponse(expense, "Expense logged successfully", 201);
  } catch (error) {
    return handleApiError(error);
  }
}
