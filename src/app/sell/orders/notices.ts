import type { HandoverNotice } from "@/modules/booking/handover";
import type { SaleNotice } from "@/modules/booking/sales";
import type { RequestNotice } from "@/modules/booking/handover";

export type CancelNotice = "vendor_cancelled" | "cancel_failed";

export const NOTICES: Record<HandoverNotice | SaleNotice | RequestNotice | CancelNotice, string> = {
  not_allowed: "Only the store's team can do this.",
  not_waiting: "This booking isn't waiting for pick-up.",
  no_card: "No saved card for the deposit. Don't hand the item over; contact support.",
  deposit_declined: "The deposit hold was declined. Don't hand the item over; ask the customer to contact us.",
  update_failed: "Couldn't update the booking. Please try again.",
  picked_up_deposit: "Deposit held. Enjoy the rental!",
  picked_up: "Marked as picked up.",
  not_out: "This booking isn't out on rent.",
  problem_reported: "Thanks. The deposit stays on hold and our team will follow up with you and the customer.",
  payout_manual: "Return recorded. Your payout needs a manual check; we'll take care of it.",
  returned_paid: "Return recorded and deposit released. Your payout is on its way.",
  payout_delayed: "Return recorded and deposit released. Your payout is delayed; we'll take care of it.",
  request_approved: "Request accepted. The renter has 24 hours to pay; we'll show it under Rentals once paid.",
  request_declined: "Request declined. The dates are free again.",
  request_expired: "This request already expired or was answered.",
  vendor_cancelled: "Booking cancelled. The renter gets a full refund and the dates are free again.",
  cancel_failed: "Couldn't cancel this booking. Please try again or contact support.",
  sale_not_waiting: "This sale isn't waiting for pick-up.",
  sold_paid: "Sale picked up. Stock updated and your payout is on its way.",
  sold_payout_manual: "Sale picked up and stock updated. Your payout needs a manual check; we'll take care of it.",
  given_away: "Marked as picked up. Thanks for giving it a second life!",
  claim_released: "Claim released. The item is available to claim again.",
  sold_payout_delayed: "Sale picked up and stock updated. Your payout is delayed; we'll take care of it.",
};

export const ERROR_NOTICES = new Set<string>(["not_allowed", "not_waiting", "no_card", "deposit_declined", "update_failed", "not_out", "sale_not_waiting", "request_expired", "cancel_failed"]);
