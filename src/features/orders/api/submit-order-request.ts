// Request/response shapes for POST /api/v1/orders. Lives here rather than
// in the route file because Next route modules may only export handlers,
// and this parsing is worth unit-testing on its own. Shape checks only:
// the domain rules (Pickup area, dates, Services, photos) are enforced by
// submitOrder so they hold for every caller, not just this route.

import { z } from "zod";
import { orderNumber, type Order } from "../domain";
import type { PaymentInstructions } from "../payment-instructions";
import { BUNDLE_PAIRS, bundleName, type Catalog } from "../service-catalog";
import type { SubmitOrderInput } from "../use-cases/submit-order";

const text = (max: number) => z.string().max(max);
const optionalText = (max: number) => z.string().max(max).nullish().transform((v) => v ?? null);

const address = z.object({
  line1: text(200),
  line2: optionalText(200),
  city: text(100),
  state: text(2),
  zip: text(10),
});

const calendarDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be YYYY-MM-DD");

const submitOrderBody = z.object({
  policyAccepted: z.boolean(),
  // BOOKING_ACKNOWLEDGMENTS ids. Missing from tabs opened before they
  // shipped: those bookings are refused with a reload hint (submitOrder).
  acknowledgedTerms: z.array(text(40)).max(20).default([]),
  // The agreement version the page showed; missing (older tabs) never matches.
  termsVersion: text(40).default(""),
  // Month and year of birth for the 18+ check; submitOrder enforces the rule.
  contact: z.object({ name: text(120), email: text(254), phone: text(30), birthMonth: z.number().int().min(1).max(12), birthYear: z.number().int() }),
  fulfillment: z.discriminatedUnion("method", [
    // accessNotes is capped at 500 by submitOrder (friendlier message); the cap here only bounds the body.
    z.object({ method: z.literal("PICKUP"), address, date: calendarDate, slot: text(40), accessNotes: optionalText(2000) }),
    // ADR-0018: no address; the shop's meetup spot is fixed. Any handoff fee a client sends is dropped here: submitOrder computes it.
    z.object({ method: z.literal("MEETUP"), date: calendarDate, slot: text(40) }),
    z.object({ method: z.literal("MAIL_IN"), address, preferredDate: calendarDate.nullish().transform((v) => v ?? null) }),
  ]),
  rush: z.boolean(),
  // A Bundle id for three pairs; absent or null for a single pair.
  bundleId: text(40).nullish().transform((v) => v ?? null),
  items: z
    .array(
      z.object({
        brand: optionalText(200),
        material: optionalText(40),
        notes: optionalText(2000),
        serviceIds: z.array(text(40)).max(10),
        photoKeys: z.array(text(200)).max(10),
      }),
    )
    .min(1)
    .max(BUNDLE_PAIRS),
});

const submissionKey = z.string().uuid();

export type ParseResult = { ok: true; value: SubmitOrderInput } | { ok: false; error: string };

/**
 * Booking tabs loaded before Bundles shipped send one `item` instead of
 * `items`. Accept that for a release, so those customers don't hit
 * "items: Required" and have to re-enter everything. Remove once no such
 * tab can still be open.
 */
function upgradeLegacyBody(body: unknown): unknown {
  if (typeof body !== "object" || body === null || "items" in body || !("item" in body)) return body;
  const { item, ...rest } = body as { item: unknown };
  return { ...rest, bundleId: null, items: [item] };
}

export function parseSubmitOrderRequest(body: unknown, idempotencyKey: string | null): ParseResult {
  const parsed = submitOrderBody.safeParse(upgradeLegacyBody(body));
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { ok: false, error: `${issue.path.join(".") || "body"}: ${issue.message}` };
  }
  if (idempotencyKey !== null && !submissionKey.safeParse(idempotencyKey).success) {
    return { ok: false, error: "Idempotency-Key header must be a UUID" };
  }
  return { ok: true, value: { ...parsed.data, submissionKey: idempotencyKey } };
}

/** What the booking confirmation needs: no internal ids beyond the order's own. */
export function toSubmitOrderResponse(order: Order, paymentInstructions: PaymentInstructions, catalog: Catalog) {
  return {
    order: {
      id: order.id,
      reference: orderNumber(order.number),
      fulfillmentMethod: order.fulfillment.method,
      estimateCents: order.estimate.cents,
      estimateIsMinimum: order.estimateIsMinimum,
      depositCents: order.deposit.cents,
      handoffFeeCents: order.handoffFee.cents,
      pairCount: order.items.length,
      /** The Bundle's name, or null for a single pair. */
      bundleName: order.bundleId === null ? null : bundleName(catalog, order.bundleId),
    },
    paymentInstructions,
  };
}

export type SubmitOrderResponse = ReturnType<typeof toSubmitOrderResponse>;
