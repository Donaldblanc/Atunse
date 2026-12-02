// ADR-0018: how a pair gets to DJ and back, and what that costs. One pure
// module shared by the booking UI and submitOrder, which recomputes the fee
// on the server (a client-sent figure is never trusted). The amounts are
// code constants for now; making them editable in admin Settings is a
// follow-up. Pure: no React, no I/O.
//
// The customer wording ("Pickup & Return", "free pickup") is allowed by the
// copy rules in features/landing/copy-rules.test.ts.

import { Money } from "@/shared/money/money";
import type { FulfillmentMethod } from "./domain";

/** The Local Meetup spot: fixed, so a Meetup booking has no customer address. */
export const MEETUP_LOCATION = {
  line1: "90-15 Queens Blvd",
  city: "Elmhurst",
  state: "NY",
  zip: "11373",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=90-15+Queens+Blvd+Elmhurst+NY+11373",
} as const;

/** Orders of this much or more (services + add-ons, before the fee and Rush) get a free NYC pickup & return, or free return shipping. */
export const FREE_HANDOFF_THRESHOLD_CENTS = 10000;

export const PICKUP_ZONES = ["QUEENS_BROOKLYN", "MANHATTAN_BRONX_SI", "OUTSIDE_NYC"] as const;
export type PickupZone = (typeof PICKUP_ZONES)[number];

export const PICKUP_ZONE_FEE_CENTS: Record<PickupZone, number> = {
  QUEENS_BROOKLYN: 1000,
  MANHATTAN_BRONX_SI: 1500,
  OUTSIDE_NYC: 2500,
};

export const PICKUP_ZONE_LABELS: Record<PickupZone, string> = {
  QUEENS_BROOKLYN: "Queens / Brooklyn",
  MANHATTAN_BRONX_SI: "Manhattan / Bronx / Staten Island",
  OUTSIDE_NYC: "Outside NYC",
};

/** Return shipping for a Mail-In order. */
export const MAIL_IN_RETURN_CENTS = 1500;

export function isPickupZone(value: string | null): value is PickupZone {
  return value !== null && (PICKUP_ZONES as readonly string[]).includes(value);
}

/**
 * The fee zone of a Pickup address, or null when it's not served (any state
 * but NY, NJ, CT, or a NY address without a 5-digit ZIP). NJ and CT are
 * Outside NYC. In NY: ZIPs 100-104 are Manhattan, the Bronx and Staten
 * Island; 111, 112, 113, 114 and 116 are Queens and Brooklyn, as are 11004
 * and 11005 (Glen Oaks / Floral Park, in Queens); every other NY ZIP is
 * Outside NYC.
 *
 * The client's list names the whole "110" prefix as Queens. It isn't: 110xx
 * is mostly Nassau County (Great Neck, Floral Park, Garden City…), and only
 * 11004 and 11005 are in Queens. So 110 is NOT a Queens prefix here (and
 * neither is 115, Nassau's Valley Stream / Westbury).
 */
export function pickupZone(state: string | null, zip: string | null): PickupZone | null {
  const st = (state ?? "").trim().toUpperCase();
  if (st === "NJ" || st === "CT") return "OUTSIDE_NYC";
  if (st !== "NY") return null;
  const digits = /^(\d{5})(-\d{4})?$/.exec((zip ?? "").trim())?.[1];
  if (!digits) return null;
  if (["100", "101", "102", "103", "104"].includes(digits.slice(0, 3))) return "MANHATTAN_BRONX_SI";
  if (["111", "112", "113", "114", "116"].includes(digits.slice(0, 3)) || digits === "11004" || digits === "11005") return "QUEENS_BROOKLYN";
  return "OUTSIDE_NYC";
}

export interface HandoffFee {
  /** What the customer pays: 0 for a Meetup or a waived fee. */
  feeCents: number;
  /** What it would be without the free-over-$100 waiver (the struck-through figure). */
  baseFeeCents: number;
  zone: PickupZone | null;
  waived: boolean;
}

export interface HandoffFeeInput {
  method: FulfillmentMethod;
  state: string | null;
  zip: string | null;
  /** Services + add-ons (a Bundle's price for a Bundle), before the fee and Rush. */
  orderSubtotalCents: number;
}

/**
 * The Handoff Fee for an order, or null when a Pickup address isn't served
 * (the caller refuses the booking). Meetup is free. Pickup is the zone's
 * fee, waived inside NYC at the free threshold; Outside NYC always pays.
 * Mail-In return shipping is waived at the threshold too.
 */
export function handoffFee(input: HandoffFeeInput): HandoffFee | null {
  const overThreshold = input.orderSubtotalCents >= FREE_HANDOFF_THRESHOLD_CENTS;
  if (input.method === "MEETUP") return { feeCents: 0, baseFeeCents: 0, zone: null, waived: false };
  if (input.method === "MAIL_IN") {
    return { feeCents: overThreshold ? 0 : MAIL_IN_RETURN_CENTS, baseFeeCents: MAIL_IN_RETURN_CENTS, zone: null, waived: overThreshold };
  }
  const zone = pickupZone(input.state, input.zip);
  if (zone === null) return null;
  const baseFeeCents = PICKUP_ZONE_FEE_CENTS[zone];
  const waived = zone !== "OUTSIDE_NYC" && overThreshold;
  return { feeCents: waived ? 0 : baseFeeCents, baseFeeCents, zone, waived };
}

function dollars(cents: number): string {
  return Money.fromCents(cents).format();
}

function addMore(subtotalCents: number): string {
  return dollars(Math.max(0, FREE_HANDOFF_THRESHOLD_CENTS - subtotalCents));
}

/**
 * The booking form's one-line note under the address/method: what the fee is
 * and how to waive it. Null for a Pickup address that isn't served yet.
 */
export function handoffFeeNote(input: HandoffFeeInput): string | null {
  if (input.method === "MEETUP") return "No fee for a Local Meetup.";
  const fee = handoffFee(input);
  if (!fee) return null;
  const threshold = dollars(FREE_HANDOFF_THRESHOLD_CENTS);
  if (input.method === "MAIL_IN") {
    return fee.waived
      ? `Free return shipping on orders of ${threshold}+.`
      : `Return shipping: ${dollars(fee.baseFeeCents)}. Add ${addMore(input.orderSubtotalCents)} more to your order for free return shipping.`;
  }
  const label = PICKUP_ZONE_LABELS[fee.zone!];
  if (fee.zone === "OUTSIDE_NYC") return `${label}: ${dollars(fee.baseFeeCents)} pickup & return.`;
  return fee.waived
    ? `Free pickup & return in ${label} on orders of ${threshold}+.`
    : `${label}: ${dollars(fee.baseFeeCents)} pickup & return. Add ${addMore(input.orderSubtotalCents)} more to your order for free pickup.`;
}

/**
 * The fee's line in the confirmation email: "Pickup & return: $10",
 * "Return shipping: FREE (orders $100+)". Null for a Meetup (no fee).
 */
export function handoffFeeLine(method: FulfillmentMethod, fee: { feeCents: number; waived: boolean }): string | null {
  if (method === "MEETUP") return null;
  const label = method === "MAIL_IN" ? "Return shipping" : "Pickup & return";
  return `${label}: ${fee.waived ? `FREE (orders ${dollars(FREE_HANDOFF_THRESHOLD_CENTS)}+)` : dollars(fee.feeCents)}`;
}

/**
 * The FAQ answer to "How do I get my sneakers to you?": the three options
 * and their fees, built from the constants above so it can't drift.
 */
export function handoffOptionsAnswer(): string {
  const threshold = dollars(FREE_HANDOFF_THRESHOLD_CENTS);
  const f = PICKUP_ZONE_FEE_CENTS;
  return (
    `Three ways. Local Meetup is free: meet DJ at ${MEETUP_LOCATION.line1}, ${MEETUP_LOCATION.city}. ` +
    `Pickup & Return in NY, NJ and CT: DJ collects from your address and brings it back, from ${dollars(f.QUEENS_BROOKLYN)} ` +
    `(${dollars(f.QUEENS_BROOKLYN)} Queens/Brooklyn, ${dollars(f.MANHATTAN_BRONX_SI)} Manhattan/Bronx/Staten Island, ${dollars(f.OUTSIDE_NYC)} elsewhere), ` +
    `free in NYC on orders of ${threshold}+. ` +
    `Mail-In from anywhere in the US: we email you where to send your pair, and return shipping is ${dollars(MAIL_IN_RETURN_CENTS)}, free on orders of ${threshold}+.`
  );
}

/** The perk a Bundle card shows when its price clears the free-handoff threshold. */
export const FREE_NYC_PICKUP_PERK = "Includes free NYC pickup";

/** Whether a Bundle card says it includes free NYC pickup: the price clears the threshold and Pickup & Return is on in Settings. */
export function bundleIncludesFreePickup(bundlePriceCents: number, pickupEnabled: boolean): boolean {
  return pickupEnabled && bundlePriceCents >= FREE_HANDOFF_THRESHOLD_CENTS;
}
