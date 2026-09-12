import { addDays, format } from "date-fns";

const DAYS_PER_MONTH_BUCKET = 30;

/** Converts a day-offset from project start into a 1-indexed month bucket. */
export function dayToMonth(dayOffset: number): number {
  return Math.max(1, Math.ceil(dayOffset / DAYS_PER_MONTH_BUCKET));
}

export function monthToStartDay(month: number): number {
  return (month - 1) * DAYS_PER_MONTH_BUCKET + 1;
}

export function formatProjectDate(projectStartDate: Date, dayOffset: number): string {
  return format(addDays(projectStartDate, dayOffset - 1), "MMM d, yyyy");
}

export function monthLabel(month: number): string {
  return `Month ${month}`;
}
