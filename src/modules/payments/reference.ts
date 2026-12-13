/**
 * Orders paid on their own store the Stripe payment intent id as their payment reference.
 * Orders paid together from a cart share one payment intent, so each stores
 * "<payment intent>/<order number>" (see migration 0054). Use stripePaymentIntentId before
 * calling Stripe with a stored reference.
 */
export function paymentReference(paymentIntent: string, orderNumber: string, grouped: boolean): string {
  return grouped ? `${paymentIntent}/${orderNumber}` : paymentIntent;
}

export function stripePaymentIntentId(reference: string): string {
  return reference.split("/")[0];
}
