// The Services page's "Pickup & Shipping" table (client feedback section 2):
// what each way of getting a pair to DJ and back costs, in customer wording.
// Every number comes from orders/handoff-fees.ts, so the page can't drift
// from what submitOrder charges. Rows for a method switched off in Settings
// are left out. Pure: no React, no I/O.

import { MAIL_IN_RETURN_CENTS, MEETUP_LOCATION, PICKUP_ZONE_FEE_CENTS } from "@/features/orders/handoff-fees";
import { Money } from "@/shared/money/money";

export interface PickupShippingRow {
  label: string;
  fee: string;
  /** The fee on orders of the free threshold or more. */
  atThreshold: string;
}

export interface PickupShippingSettings {
  allowLocalMeetup: boolean;
  allowLocalDropOff: boolean;
  allowMailIn: boolean;
}

const dollars = (cents: number) => Money.fromCents(cents).format();

export function pickupShippingRows(settings: PickupShippingSettings): PickupShippingRow[] {
  const pickup: PickupShippingRow[] = settings.allowLocalDropOff
    ? [
        { label: "Queens / Brooklyn", fee: dollars(PICKUP_ZONE_FEE_CENTS.QUEENS_BROOKLYN), atThreshold: "Free" },
        { label: "Manhattan / Bronx / Staten Island", fee: dollars(PICKUP_ZONE_FEE_CENTS.MANHATTAN_BRONX_SI), atThreshold: "Free" },
        { label: "Outside NYC (Long Island, Westchester, NJ, CT)", fee: dollars(PICKUP_ZONE_FEE_CENTS.OUTSIDE_NYC), atThreshold: "Full fee" },
      ]
    : [];
  const meetup: PickupShippingRow[] = settings.allowLocalMeetup
    ? [{ label: `Local Meetup (${MEETUP_LOCATION.line1}, ${MEETUP_LOCATION.city})`, fee: "Free", atThreshold: "\u2014" }]
    : [];
  const mailIn: PickupShippingRow[] = settings.allowMailIn
    ? [{ label: "Mail-In return shipping", fee: dollars(MAIL_IN_RETURN_CENTS), atThreshold: "Free" }]
    : [];
  return [...pickup, ...meetup, ...mailIn];
}
