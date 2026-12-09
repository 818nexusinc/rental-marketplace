/** Minimal facts kept from a verified ID check. Date of birth is used for the age check and dropped. */
export interface IdentityEvidence {
  source: "stripe_identity";
  age_over_18: boolean;
  address_province?: string;
  address_country?: string;
}

export function ageOn(dob: { year: number | null; month: number | null; day: number | null } | null | undefined, today: Date): number | null {
  if (!dob?.year || !dob.month || !dob.day) return null;
  let age = today.getUTCFullYear() - dob.year;
  const beforeBirthday = today.getUTCMonth() + 1 < dob.month || (today.getUTCMonth() + 1 === dob.month && today.getUTCDate() < dob.day);
  if (beforeBirthday) age -= 1;
  return age;
}

export function evidenceFrom(outputs: {
  dob?: { year: number | null; month: number | null; day: number | null } | null;
  address?: { state?: string | null; country?: string | null } | null;
} | null | undefined, today: Date = new Date()): IdentityEvidence {
  const age = ageOn(outputs?.dob, today);
  const e: IdentityEvidence = { source: "stripe_identity", age_over_18: age != null && age >= 18 };
  if (outputs?.address?.state) e.address_province = outputs.address.state;
  if (outputs?.address?.country) e.address_country = outputs.address.country;
  return e;
}
