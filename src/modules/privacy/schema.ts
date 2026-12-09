/** Sections of "download my data", in the order they appear in the file. */
export const EXPORT_SECTIONS = [
  "profile", "home_address", "verifications", "orders", "messages_sent", "reviews", "ratings_received", "stores", "emails", "listing_drafts", "privacy_requests",
] as const;

export type DataExport = {
  generated_at: string;
  account: { id: string; email: string | null };
  note: string;
} & Record<(typeof EXPORT_SECTIONS)[number], unknown[]>;

export function exportFilename(now = new Date()): string {
  return `my-marketplace-data-${now.toISOString().slice(0, 10)}.json`;
}
