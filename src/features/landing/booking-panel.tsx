"use client";

import Link from "next/link";
import { MapPin, Clock, Tag, Package, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { ArrowIcon } from "./arrow-icon";
import { FREE_HANDOFF_THRESHOLD_CENTS, MAIL_IN_RETURN_CENTS, MEETUP_LOCATION, PICKUP_ZONE_FEE_CENTS } from "@/features/orders/handoff-fees";
import { FULFILLMENT_LABELS, type FulfillmentMethod } from "@/features/orders/domain";
import { Money } from "@/shared/money/money";

// The lowest price a pair can be booked at (the cheapest cleaning tier), from
// the same catalog the booking flow and the server's estimate use: the page
// passes it in as `fromPrice` (startingPrice in service-catalog.ts).

type BookingMode = "meetup" | "pickup" | "mail-in";

const dollars = (cents: number) => Money.fromCents(cents).format();

type BookingModeConfig = {
  label: string;
  rows: { icon: LucideIcon; title: string; subtitle?: string }[];
  cta: string;
  href: string;
};

function modes(fromPrice: string | null): Record<BookingMode, BookingModeConfig> {
  const FROM_PRICE = fromPrice ? `Pricing from ${fromPrice}` : "Transparent pricing";
  const FREE_AT = dollars(FREE_HANDOFF_THRESHOLD_CENTS);
  return {
  meetup: {
    label: FULFILLMENT_LABELS.MEETUP,
    rows: [
      { icon: MapPin, title: `${MEETUP_LOCATION.line1}, ${MEETUP_LOCATION.city}`, subtitle: "Meet DJ at his spot and get your pair back there. No address needed" },
      { icon: Clock, title: "Cleanings typically take about 72 hours", subtitle: "Timelines are estimates" },
      { icon: Tag, title: FROM_PRICE, subtitle: "No handoff fee. Final pricing based on condition and service" },
    ],
    cta: "Book a Local Meetup",
    href: "/booking?method=meetup",
  },
  pickup: {
    label: FULFILLMENT_LABELS.PICKUP,
    rows: [
      { icon: MapPin, title: "NY / NJ / CT", subtitle: "DJ collects from your address and brings it back" },
      { icon: Clock, title: "Cleanings typically take about 72 hours", subtitle: "Timelines are estimates" },
      { icon: Tag, title: `Pickup from ${dollars(Math.min(...Object.values(PICKUP_ZONE_FEE_CENTS)))} · Free in NYC on orders ${FREE_AT}+`, subtitle: `${FROM_PRICE}. The fee is set by your ZIP` },
    ],
    cta: "Book Pickup & Return",
    href: "/booking?method=pickup",
  },
  "mail-in": {
    label: FULFILLMENT_LABELS.MAIL_IN,
    rows: [
      // ADR-0010: the customer arranges their own shipping; we don't send labels.
      { icon: Package, title: "Ships anywhere in the US", subtitle: "We'll email you where to send it, and ship it back" },
      { icon: Clock, title: "Typically 5–10 business days round trip", subtitle: "Estimated, including transit both ways" },
      { icon: Tag, title: `${dollars(MAIL_IN_RETURN_CENTS)} return shipping · Free on ${FREE_AT}+`, subtitle: `${FROM_PRICE}. Final pricing based on condition and service` },
    ],
    cta: "Book a mail-in",
    href: "/booking?method=mail-in",
  },
  };
}

// Tab order, and the default tab is the first enabled one.
const MODE_ORDER: { mode: BookingMode; method: FulfillmentMethod }[] = [
  { mode: "pickup", method: "PICKUP" },
  { mode: "meetup", method: "MEETUP" },
  { mode: "mail-in", method: "MAIL_IN" },
];

export function BookingPanel({ fromPrice, enabled }: { fromPrice: string | null; enabled: Record<FulfillmentMethod, boolean> }) {
  const available = MODE_ORDER.filter((entry) => enabled[entry.method]).map((entry) => entry.mode);
  const [chosen, setMode] = useState<BookingMode | null>(null);
  const mode = chosen && available.includes(chosen) ? chosen : available[0];
  const ALL_MODES = modes(fromPrice);
  if (mode === undefined) return null; // every method is off: nothing to book
  const MODES = Object.fromEntries(available.map((key) => [key, ALL_MODES[key]])) as Partial<Record<BookingMode, BookingModeConfig>>;
  const config = ALL_MODES[mode];

  return (
    <div className="landing-booking" id="process">
      <h2>Booking &amp; Pricing</h2>
      <div className="landing-booking-toggle">
        {available.map((key) => (
          <button
            type="button"
            key={key}
            data-active={mode === key}
            aria-pressed={mode === key}
            onClick={() => setMode(key)}
          >
            {ALL_MODES[key].label}
          </button>
        ))}
      </div>

      {config.rows.map((row) => (
        <div className="landing-booking-row" key={row.title}>
          <span className="landing-booking-icon" aria-hidden="true">
            <row.icon size={16} />
          </span>
          <div>
            <strong>{row.title}</strong>
            {row.subtitle && <span>{row.subtitle}</span>}
          </div>
        </div>
      ))}
      <Link className="landing-btn-primary" href={config.href}>
        {config.cta}
        <ArrowIcon />
      </Link>
    </div>
  );
}
