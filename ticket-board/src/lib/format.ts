const dateTime = new Intl.DateTimeFormat("en-IE", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Dublin",
});

export const formatDateTime = (iso: string): string => dateTime.format(new Date(iso));

export function timeLeft(expiresAt: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((Date.parse(expiresAt) - now) / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h left`;
  if (hours > 0) return `${hours}h ${minutes % 60}m left`;
  return `${minutes}m left`;
}

export const formatMoney = (cents: number): string => `€${(cents / 100).toFixed(2)}`;

const dateOnly = new Intl.DateTimeFormat("en-IE", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats a plain YYYY-MM-DD date without shifting it by a timezone. */
export const formatDate = (date: string): string => dateOnly.format(new Date(`${date}T00:00:00Z`));
