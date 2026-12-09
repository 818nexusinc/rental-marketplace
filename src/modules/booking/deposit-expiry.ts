const DAY_MS = 86_400_000;

/**
 * When a card hold lapses. Stripe reports it on the charge (capture_before); if it doesn't,
 * assume the usual 7 days for an online card payment, minus a safety margin.
 */
export function holdExpiry(captureBefore: number | null | undefined, now = Date.now()): Date {
  if (captureBefore && captureBefore * 1000 > now) return new Date(captureBefore * 1000);
  return new Date(now + 7 * DAY_MS - 6 * 3_600_000);
}
