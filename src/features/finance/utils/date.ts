/**
 * Pure calendar-date and timezone-safe helpers for Financial Intelligence.
 * All date strings use `YYYY-MM-DD` and month strings use `YYYY-MM`.
 * Week convention: Monday -> Sunday (7 consecutive calendar days).
 */

export type FinanceTimeView = "DAY" | "WEEK" | "MONTH";

/**
 * Returns today's `YYYY-MM-DD` calendar date in the given IANA timezone.
 */
export function getTodayInTimezone(timezone = "UTC"): string {
  try {
    const formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    return formatter.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

/**
 * Extracts the local hour (0-23) for a timestamp in the given IANA timezone.
 */
export function getHourInTimezone(dateInput: Date | string, timezone = "UTC"): number {
  try {
    const d = typeof dateInput === "string" ? new Date(dateInput) : dateInput;
    const hourStr = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hour12: false,
    }).format(d);
    const parsed = parseInt(hourStr, 10);
    return Number.isNaN(parsed) ? 0 : parsed % 24;
  } catch {
    return new Date(dateInput).getUTCHours();
  }
}

/**
 * Parses a `YYYY-MM-DD` string into UTC midnight Date safely (no browser-local shifts).
 */
function parseDateUTC(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map((v) => parseInt(v, 10));
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
}

/**
 * Formats a UTC Date back into `YYYY-MM-DD`.
 */
function formatDateUTC(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Adds (or subtracts) calendar days to a `YYYY-MM-DD` string cleanly.
 */
export function addDays(dateStr: string, days: number): string {
  const dt = parseDateUTC(dateStr);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatDateUTC(dt);
}

/**
 * Adds (or subtracts) calendar months to a `YYYY-MM` string cleanly.
 */
export function addMonths(monthStr: string, delta: number): string {
  const [yStr, mStr] = monthStr.split("-");
  let y = parseInt(yStr, 10);
  let m = parseInt(mStr, 10) + delta;
  while (m <= 0) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, "0")}`;
}

/**
 * Returns the number of calendar days in a `YYYY-MM` month.
 */
export function getDaysInMonth(monthStr: string): number {
  const [yStr, mStr] = monthStr.split("-");
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Returns startDate, endDate, and ordered `YYYY-MM-DD` day list for a month.
 */
export function getMonthRange(monthStr: string): {
  startDate: string;
  endDate: string;
  days: string[];
} {
  const totalDays = getDaysInMonth(monthStr);
  const days: string[] = [];
  for (let d = 1; d <= totalDays; d++) {
    days.push(`${monthStr}-${String(d).padStart(2, "0")}`);
  }
  return {
    startDate: days[0],
    endDate: days[days.length - 1],
    days,
  };
}

/**
 * Computes the Monday -> Sunday week containing `anchorDateStr` (`YYYY-MM-DD`).
 */
export function getWeekRange(anchorDateStr: string): {
  startDate: string;
  endDate: string;
  days: string[];
  label: string;
} {
  const dt = parseDateUTC(anchorDateStr);
  // getUTCDay(): 0 = Sun, 1 = Mon, ..., 6 = Sat
  const utcDay = dt.getUTCDay();
  const offsetFromMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = addDays(anchorDateStr, offsetFromMonday);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    days.push(addDays(monday, i));
  }
  const sunday = days[6];
  return {
    startDate: monday,
    endDate: sunday,
    days,
    label: `${formatShortDate(monday)} – ${formatDisplayDate(sunday)}`,
  };
}

const MONTH_NAMES_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const WEEKDAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Formats `YYYY-MM-DD` as `"5 Dec 2026"`.
 */
export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const dt = parseDateUTC(dateStr);
  const day = dt.getUTCDate();
  const month = MONTH_NAMES_SHORT[dt.getUTCMonth()] || "";
  const year = dt.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

/**
 * Formats `YYYY-MM-DD` as `"5 Dec"`.
 */
export function formatShortDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const dt = parseDateUTC(dateStr);
  return `${dt.getUTCDate()} ${MONTH_NAMES_SHORT[dt.getUTCMonth()] || ""}`;
}

/**
 * Formats `YYYY-MM-DD` weekday short label e.g. `"Mon"`.
 */
export function getWeekdayShort(dateStr: string): string {
  const dt = parseDateUTC(dateStr);
  return WEEKDAY_NAMES_SHORT[dt.getUTCDay()] || "";
}

/**
 * Formats `YYYY-MM` as `"December 2026"`.
 */
export function formatMonthLabel(monthStr: string): string {
  if (!monthStr || monthStr.length < 7) return monthStr;
  const [yStr, mStr] = monthStr.split("-");
  const idx = parseInt(mStr, 10) - 1;
  const fullNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  return `${fullNames[idx] || mStr} ${yStr}`;
}
