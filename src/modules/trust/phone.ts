/**
 * Canadian (NANP) phone numbers typed any common way: "506 555 0123", "(506) 555-0123",
 * "+1 506-555-0123". Returns E.164 ("+15065550123") or null when it isn't a valid number.
 */
export function toCanadianE164(input: string): string | null {
  let digits = input.replace(/[^\d]/g, "");
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  // Area code and exchange can't start with 0 or 1; N11 codes (411, 911, ...) aren't numbers.
  if (!/^[2-9]\d{2}[2-9]\d{6}$/.test(digits)) return null;
  if (/^[2-9]11/.test(digits) || /^\d{3}[2-9]11/.test(digits)) return null;
  return `+1${digits}`;
}

/** "+15065550123" -> "(506) 555-0123" for showing back to the person. */
export function formatPhone(e164: string): string {
  const d = e164.replace(/^\+1/, "");
  return d.length === 10 ? `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}` : e164;
}

/** Supabase stores phones without "+"; compare in E.164. */
export function sameNumber(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/^\+/, "") === b.replace(/^\+/, "");
}
