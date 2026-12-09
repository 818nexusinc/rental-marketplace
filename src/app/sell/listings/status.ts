import type { ListingStatus } from "@/modules/listings/service";

export const STATUS_LABEL: Record<ListingStatus, { label: string; className: string }> = {
  draft: { label: "Draft", className: "bg-zinc-100 text-zinc-700" },
  pending_review: { label: "In review", className: "bg-amber-100 text-amber-900" },
  published: { label: "Live", className: "bg-emerald-100 text-emerald-900" },
  paused: { label: "Paused", className: "bg-zinc-200 text-zinc-800" },
  rejected: { label: "Not approved", className: "bg-red-100 text-red-800" },
  archived: { label: "Archived", className: "bg-zinc-100 text-zinc-500" },
};

export const SAVED_MESSAGE: Record<string, string> = {
  published: "Your listing is live. Share it below so your followers can see it.",
  pending_review: "Saved. Our team checks items in this category before they go live, usually within a day.",
  draft: "Saved as a draft. Publish it when you're ready.",
  paused: "Paused. It's hidden until you resume it.",
  archived: "Listing archived.",
  error: "That didn't work. Please try again.",
};
