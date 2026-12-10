/**
 * Provider-independent interfaces (spec §13, §21, §49, §68). Domain code depends on these,
 * never on a vendor SDK. Every result says whether it came from a sandbox so test data can
 * never be shown as live (spec §107).
 */

export type IntegrationMode = "disabled" | "sandbox" | "production";

export interface ProviderResult<T> {
  data: T;
  provider: string;
  mode: Exclude<IntegrationMode, "disabled">;
}

export class IntegrationUnavailableError extends Error {
  constructor(public readonly provider: string, public readonly activationDependency: string) {
    super(`${provider} is not enabled: ${activationDependency}`);
  }
}

// Identity -------------------------------------------------------------------

export interface IdentityProvider {
  readonly name: string;
  createVerificationSession(input: { profileId: string; returnUrl: string; requireSelfie: boolean }):
    Promise<ProviderResult<{ sessionRef: string; redirectUrl: string }>>;
  getVerificationOutcome(sessionRef: string):
    Promise<ProviderResult<{ status: "processing" | "verified" | "requires_input" | "canceled"; ageOver18?: boolean; documentCountry?: string }>>;
}

// Payments -------------------------------------------------------------------

export interface PaymentProvider {
  readonly name: string;
  createConnectedAccountOnboarding(input: { organizationId: string; returnUrl: string; refreshUrl: string }):
    Promise<ProviderResult<{ accountRef: string; onboardingUrl: string }>>;
  createPayment(input: { orderId: string; amountCents: number; currency: "CAD"; idempotencyKey: string }):
    Promise<ProviderResult<{ paymentRef: string; clientSecret: string }>>;
  authorizeDeposit(input: { vendorOrderId: string; amountCents: number; idempotencyKey: string }):
    Promise<ProviderResult<{ authorizationRef: string; expiresAt: string }>>;
  releaseDeposit(authorizationRef: string): Promise<ProviderResult<{ released: true }>>;
}

// Shipping (Freightcom first, phase 2) ----------------------------------------

export interface ShippingRate {
  rateRef: string;
  carrier: string;
  service: string;
  totalCents: number;
  transitDays?: number;
  expiresAt?: string;
}

export interface ShipmentPackage { weightKg: number; lengthCm: number; widthCm: number; heightCm: number }

export interface ShippingProvider {
  readonly name: string;
  requestRates(input: { originPostal: string; destinationPostal: string; packages: ShipmentPackage[] }):
    Promise<ProviderResult<ShippingRate[]>>;
  /** Buys the label for a rate; returns tracking and a label document. */
  buyLabel(input: { rateRef: string; shipmentId: string; idempotencyKey: string }):
    Promise<ProviderResult<{ shipmentRef: string; trackingNumber: string; labelPdf: Uint8Array }>>;
  cancelShipment(shipmentRef: string): Promise<ProviderResult<{ cancelled: boolean }>>;
  track(shipmentRef: string): Promise<ProviderResult<{ status: string; events: { status: string; description: string; occurredAt: string; eventId: string }[] }>>;
}

// Insurance (phase 3, no provider chosen) --------------------------------------

export interface InsuranceProvider {
  readonly name: string;
  checkEligibility(input: { categorySlug: string; valueCents: number; rentalDays: number; province: string }):
    Promise<ProviderResult<{ eligible: boolean; reasons: string[] }>>;
  /** A priced offer the customer can accept; never shown as cover until bound. */
  quote(input: { orderId: string; valueCents: number; startsAt: string; endsAt: string; province: string }):
    Promise<ProviderResult<{ quoteRef: string; premiumCents: number; deductibleCents: number; wordingUrl: string; expiresAt: string }>>;
  /** Binds cover; only a confirmed policy reference makes an order insured. */
  bind(input: { quoteRef: string; idempotencyKey: string }): Promise<ProviderResult<{ policyRef: string; certificateUrl: string }>>;
  /** Claims are decided by the provider, never by the platform. */
  fileClaim(input: { policyRef: string; description: string; evidencePaths: string[] }): Promise<ProviderResult<{ claimRef: string; status: string }>>;
}
