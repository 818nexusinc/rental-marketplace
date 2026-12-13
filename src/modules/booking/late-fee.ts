/** Days late and the fee owed, from the return time. A 2-hour grace period applies. Deterministic. */
export function lateFee(endsAt: Date, returnedAt: Date, perDayCents: number, depositCents: number): { daysLate: number; feeCents: number } {
  const lateMs = returnedAt.getTime() - endsAt.getTime() - 2 * 60 * 60 * 1000;
  if (lateMs <= 0 || perDayCents <= 0) return { daysLate: 0, feeCents: 0 };
  const daysLate = Math.ceil(lateMs / 86_400_000);
  // What can be collected is limited to the deposit held; anything above goes to staff.
  return { daysLate, feeCents: Math.min(daysLate * perDayCents, Math.max(depositCents, 0)) };
}
