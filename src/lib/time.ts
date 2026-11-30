export const STORE_TIME_ZONE = "Africa/Kigali";

export type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number;
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string) {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  const created = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    weekday: "short",
    hour12: false,
  });
  formatterCache.set(timeZone, created);
  return created;
}

export function zonedParts(date: Date, timeZone = STORE_TIME_ZONE): ZonedParts {
  const parts = formatter(timeZone).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  const weekdayName = values.get("weekday") ?? "Sun";
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return {
    year: Number(values.get("year") ?? 1970),
    month: Number(values.get("month") ?? 1),
    day: Number(values.get("day") ?? 1),
    hour: Number(values.get("hour") ?? 0) % 24,
    minute: Number(values.get("minute") ?? 0),
    second: Number(values.get("second") ?? 0),
    weekday: Math.max(0, weekdays.indexOf(weekdayName)),
  };
}

export function zonedHour(date: Date, timeZone = STORE_TIME_ZONE): number {
  return zonedParts(date, timeZone).hour;
}

export function zonedDateKey(date: Date, timeZone = STORE_TIME_ZONE): string {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

/**
 * Returns a UTC-noon Date for the local calendar day. Using noon keeps the
 * calendar date stable when the value is formatted in another timezone.
 */
export function zonedCalendarDate(date: Date, timeZone = STORE_TIME_ZONE): Date {
  const parts = zonedParts(date, timeZone);
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
}

export function addBusinessDays(
  startDate: Date,
  days: number,
  options: { timeZone?: string; weekendsCount?: boolean } = {},
): Date {
  const timeZone = options.timeZone ?? STORE_TIME_ZONE;
  const result = zonedCalendarDate(startDate, timeZone);
  let added = 0;
  const target = Math.max(0, Math.trunc(days));

  while (added < target) {
    result.setUTCDate(result.getUTCDate() + 1);
    const day = result.getUTCDay();
    if (options.weekendsCount || (day !== 0 && day !== 6)) added += 1;
  }

  return result;
}

export function isCutoffPassed(
  cutoffHour: number,
  now: Date = new Date(),
  timeZone = STORE_TIME_ZONE,
): boolean {
  return zonedHour(now, timeZone) >= cutoffHour;
}
