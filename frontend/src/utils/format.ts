const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
});

/**
 * Formats integer minor-unit paise (e.g. 149900) into localized INR currency (e.g. "₹1,499.00").
 */
export function formatPriceFromPaise(paise: number): string {
  if (paise === 0) return 'Free';
  return inrFormatter.format(paise / 100);
}

/**
 * Formats an ISO-8601 UTC timestamp into the user's local timezone date and time.
 */
export function formatLocalDateTime(isoUtc: string): string {
  const date = new Date(isoUtc);
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Converts a local `<input type="datetime-local">` value into an ISO-8601 UTC string for the API.
 */
export function localInputToUtcIso(localDateTime: string): string {
  return new Date(localDateTime).toISOString();
}

/**
 * Converts a UTC ISO string to a local `YYYY-MM-DDTHH:mm` value for `<input type="datetime-local">`.
 */
export function utcIsoToLocalInput(isoUtc: string): string {
  const d = new Date(isoUtc);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
