import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { expireRequestsNow } from "@/modules/booking/orders";
import { renewDepositHolds } from "@/modules/booking/deposits";
import {
  expireGiveawayClaims, OVERDUE_CASE_DAYS, openOverdueCase, overdueRentals, releaseLapsedHolds, rentalRemindersDue, sweepUnpaidOrders,
} from "@/modules/booking/housekeeping";
import { notifyAbandonedCarts, notifyGiveawayReleased, notifyRentalOverdue, notifyRentalReminder } from "@/modules/notifications/events";
import { expireCertificates } from "@/modules/protection/insurance";
import { applyRetention } from "@/modules/privacy/closure";
import { runScheduledGrowthAgents } from "@/modules/growth/run";

export type JobName = "housekeeping" | "reminders";

/**
 * Runs each step on its own, so one failing step doesn't stop the rest, and logs the run in
 * housekeeping_runs. Every step is safe to repeat: the scheduler may call twice.
 */
async function logged(job: JobName, steps: Record<string, () => Promise<unknown>>) {
  const db = createSupabaseAdminClient();
  const { data: run } = await db.from("housekeeping_runs").insert({ job }).select("id").maybeSingle();
  const result: Record<string, unknown> = {};
  const errors: string[] = [];
  for (const [name, step] of Object.entries(steps)) {
    try {
      result[name] = await step();
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      errors.push(`${name}: ${message}`);
      console.error(`job ${job} step ${name} failed`, e);
    }
  }
  if (run) {
    await db.from("housekeeping_runs")
      .update({ finished_at: new Date().toISOString(), result, error: errors.length ? errors.join("; ").slice(0, 2000) : null })
      .eq("id", (run as { id: number }).id);
  }
  return { ok: errors.length === 0, result, errors };
}

/** Hourly: expire requests, settle abandoned checkouts, free stale giveaways, renew deposit holds, lapsed certificates and holds. */
export function runHousekeeping() {
  return logged("housekeeping", {
    // Requests first: the later steps must not touch their held dates.
    expiredRequests: expireRequestsNow,
    unpaidOrders: sweepUnpaidOrders,
    expiredGiveaways: async () => {
      const ids = await expireGiveawayClaims();
      for (const id of ids) await notifyGiveawayReleased(id, "expired");
      return ids.length;
    },
    renewedDeposits: renewDepositHolds,
    expiredCertificates: expireCertificates,
    lapsedHolds: releaseLapsedHolds,
    // Only kinds a super admin approved are cleaned; the rest just report what's due.
    retention: applyRetention,
    // Spam-limit counters older than two days.
    rateCounters: async () => {
      const { data } = await createSupabaseAdminClient().rpc("prune_rate_hits");
      return data ?? 0;
    },
  });
}

/** Daily: pick-up and return reminders for today and tomorrow; late-return nudges and staff cases; scheduled growth-agent drafts. */
export function runReminders() {
  return logged("reminders", {
    rentalReminders: async () => {
      const due = await rentalRemindersDue();
      for (const r of due) await notifyRentalReminder(r.order_id, r.booking_id, r.kind, r.due_on);
      return due.length;
    },
    overdueRentals: async () => {
      const late = await overdueRentals();
      let cases = 0;
      for (const r of late) {
        await notifyRentalOverdue(r.order_id, r.booking_id, r.due_on);
        if (r.days_overdue >= OVERDUE_CASE_DAYS && (await openOverdueCase(r))) cases++;
      }
      return { late: late.length, newCases: cases };
    },
    // One reminder per cart left for a day (dates and stock aren't held until payment).
    cartReminders: notifyAbandonedCarts,
    // Growth agents the owner scheduled: drafts only, nothing is sent or posted.
    growthAgents: runScheduledGrowthAgents,
  });
}
