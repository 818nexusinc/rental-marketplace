import { toHandle } from "@/modules/sharing/links";
import type { OnboardingInput } from "./onboarding-schema";

/**
 * People who only want to give things away skip the store set-up: their giving page is a
 * personal (individual) store that only sells at $0, no delivery, named as they like.
 */
export interface GiverDetails { displayName: string; line1: string; line2: string; city: string; postalCode: string }

/** A store link like "dolly-k3f9" (name plus a short random tail so it is rarely taken). */
export function giverHandle(name: string, random: () => number = Math.random): string {
  const base = (toHandle(name) ?? "giver").slice(0, 30).replace(/-+$/, "");
  const tail = Math.floor(random() * 36 ** 4).toString(36).padStart(4, "0");
  return `${base.length >= 2 ? base : "giver"}-${tail}`;
}

export function giverOnboardingInput(d: GiverDetails, handle: string): Record<keyof OnboardingInput, unknown> {
  return {
    kind: "individual", displayName: d.displayName, legalName: "", handle,
    rents: false, sells: true,
    line1: d.line1, line2: d.line2, city: d.city, province: "NB", postalCode: d.postalCode,
    offersDelivery: false, deliveryRadiusKm: undefined,
  };
}
