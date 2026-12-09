import type { HandoverNotice } from "@/modules/booking/handover";
import type { SaleNotice } from "@/modules/booking/sales";
import type { RequestNotice } from "@/modules/booking/handover";

export type CancelNotice = "vendor_cancelled" | "cancel_failed";
export type RatingNotice = "rated" | "rating_missing" | "rating_failed";

export const NOTICES: Record<HandoverNotice | SaleNotice | RequestNotice | CancelNotice | RatingNotice, string> = {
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
  rated: "Thanks. Your rating helps other stores.",
  rating_missing: "Choose 1 to 5 stars.",
  rating_failed: "Your rating didn't save. You can rate each order once, within 60 days.",
};

export const NOTICES_FR: Record<keyof typeof NOTICES, string> = {
  not_allowed: "Seule l'équipe de la boutique peut faire ceci.",
  not_waiting: "Cette réservation n'attend pas de cueillette.",
  no_card: "Aucune carte enregistrée pour le dépôt. Ne remettez pas l'article; communiquez avec le soutien.",
  deposit_declined: "La retenue du dépôt a été refusée. Ne remettez pas l'article; demandez au client de nous contacter.",
  update_failed: "Impossible de mettre à jour la réservation. Veuillez réessayer.",
  picked_up_deposit: "Dépôt retenu. Bonne location!",
  picked_up: "Marqué comme récupéré.",
  not_out: "Cette réservation n'est pas en location.",
  problem_reported: "Merci. Le dépôt reste retenu et notre équipe fera le suivi avec vous et le client.",
  payout_manual: "Retour enregistré. Votre versement doit être vérifié manuellement; nous nous en occupons.",
  returned_paid: "Retour enregistré et dépôt libéré. Votre versement est en route.",
  payout_delayed: "Retour enregistré et dépôt libéré. Votre versement est retardé; nous nous en occupons.",
  request_approved: "Demande acceptée. Le locataire a 24 heures pour payer; elle apparaîtra sous Locations une fois payée.",
  request_declined: "Demande refusée. Les dates sont de nouveau libres.",
  request_expired: "Cette demande a déjà expiré ou reçu une réponse.",
  vendor_cancelled: "Réservation annulée. Le locataire est remboursé en entier et les dates sont de nouveau libres.",
  cancel_failed: "Impossible d'annuler cette réservation. Réessayez ou communiquez avec le soutien.",
  sale_not_waiting: "Cette vente n'attend pas de cueillette.",
  sold_paid: "Vente récupérée. Stock mis à jour et votre versement est en route.",
  sold_payout_manual: "Vente récupérée et stock mis à jour. Votre versement doit être vérifié manuellement; nous nous en occupons.",
  given_away: "Marqué comme récupéré. Merci de lui donner une seconde vie!",
  claim_released: "Réservation du don libérée. L'article peut de nouveau être réclamé.",
  sold_payout_delayed: "Vente récupérée et stock mis à jour. Votre versement est retardé; nous nous en occupons.",
  rated: "Merci. Votre note aide les autres boutiques.",
  rating_missing: "Choisissez de 1 à 5 étoiles.",
  rating_failed: "Votre note n'a pas été enregistrée. Vous pouvez noter chaque commande une fois, dans les 60 jours.",
};

export const ERROR_NOTICES = new Set<string>(["not_allowed", "not_waiting", "no_card", "deposit_declined", "update_failed", "not_out", "sale_not_waiting", "request_expired", "cancel_failed", "rating_missing", "rating_failed"]);
