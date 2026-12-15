import { Money } from "@/shared/money/money";
import { handoffFee } from "@/features/orders/handoff-fees";
import type { FulfillmentMethod } from "@/features/orders/domain";
import {
  alsoFromNotes,
  catalogService,
  RUSH_FEE_CENTS,
  rushFeeNote,
  suedeFeeNote,
  type Catalog,
} from "@/features/orders/service-catalog";

/** One priced thing in the summary: a catalog Service, or a Bundle. */
export type PricedLine = {
  name: string;
  baseCents: number;
  isMinimum: boolean;
  /** The Suede Fee this line carries on a Suede pair; 0 = none. */
  suedeFeeCents: number;
  /** Price notes other than the Suede fee, e.g. "Sole from $40+". */
  notes: string[];
};

export type ComputedPricing = {
  name: string;
  /** Integer cents, the same math as the server's estimateItem/estimateOrder. */
  totalCents: number;
  /**
   * Services + add-ons (a Bundle's price for a Bundle), before Rush and the
   * Handoff Fee: what the free-handoff threshold is measured against. The same
   * figure as the server's itemsSubtotal over the pairs' estimates.
   */
  subtotalCents: number;
  /** The total is a minimum ("$55+"), exactly when the server's estimateIsMinimum is. */
  isMinimum: boolean;
  price: string;
  priceNote: string | undefined;
};

export function pricedLineForService(catalog: Catalog, serviceId: string): PricedLine {
  const service = catalogService(catalog, serviceId);
  return {
    name: service.name,
    baseCents: service.baseCents,
    isMinimum: service.isMinimum,
    suedeFeeCents: service.suedeFeeCents,
    notes: alsoFromNotes(service),
  };
}

/**
 * The Add-ons chosen across the booking's pairs, one line each, labelled
 * with their pair when there's more than one (e.g. "Lace Replacement · Pair 2").
 */
export function addOnLines(catalog: Catalog, addOnIdsByPair: string[][]): (PricedLine & { key: string })[] {
  return addOnIdsByPair.flatMap((addOnIds, pair) =>
    addOnIds.map((id) => {
      const line = pricedLineForService(catalog, id);
      const label = addOnIdsByPair.length > 1 ? `${line.name} · Pair ${pair + 1}` : line.name;
      return { ...line, name: label, key: `${pair}-${id}` };
    }),
  );
}

// Single-pair services are additive — a customer can select Standard
// Clean, Oxidation Restoration, and Painting all on the same pair — so
// price/name/note are computed over the whole selected set, not one
// service. Everything comes from the catalog in integer cents, with
// the same rules as the server's estimate: the Suede fee is the largest fee
// among the selected services, charged once, only when the material is Suede;
// Rush is a flat fee on top; any minimum ("from $25+") price makes the
// total a minimum too. `addOns` count toward the total but not the name,
// which stays the main selection (the summary lists Add-ons on their own).
export function computeMultiServicePricing(
  mainLines: PricedLine[],
  material: string,
  rush: boolean,
  addOns: PricedLine[] = [],
): ComputedPricing {
  if (mainLines.length === 0) return { name: "No service selected", totalCents: 0, subtotalCents: 0, isMinimum: false, price: "$0", priceNote: undefined };
  const lines = [...mainLines, ...addOns];

  const suedeFeeCents = Math.max(0, ...lines.map((line) => line.suedeFeeCents));
  const hasSuedeFee = suedeFeeCents > 0;
  const suedeApplies = hasSuedeFee && material === "Suede";
  const subtotalCents = lines.reduce((sum, line) => sum + line.baseCents, 0) + (suedeApplies ? suedeFeeCents : 0);
  const totalCents = subtotalCents + (rush ? RUSH_FEE_CENTS : 0);
  const notes = [
    ...lines.flatMap((line) => line.notes),
    hasSuedeFee ? suedeFeeNote(suedeFeeCents, suedeApplies) : null,
    rush ? rushFeeNote() : null,
  ].filter((n): n is string => Boolean(n));

  const isMinimum = lines.some((line) => line.isMinimum);
  return {
    name: mainLines.map((line) => line.name).join(" + "),
    totalCents,
    subtotalCents,
    isMinimum,
    price: formatTotal(totalCents, isMinimum),
    priceNote: notes.length > 0 ? notes.join(" · ") : undefined,
  };
}

function formatTotal(totalCents: number, isMinimum: boolean): string {
  return `${Money.fromCents(totalCents).format()}${totalCents > 0 && isMinimum ? "+" : ""}`;
}

/** The Handoff Fee's line in the order summary and on Review. */
export type HandoffLine = {
  /** "Local Meetup", "Pickup & Return fee" or "Return shipping". */
  label: string;
  /** What the customer pays: 0 for a Meetup or a waived fee. */
  feeCents: number;
  /** The fee before the free-over-$100 waiver (the struck-through figure). */
  baseFeeCents: number;
  waived: boolean;
};

const HANDOFF_LABELS: Record<FulfillmentMethod, string> = {
  MEETUP: "Local Meetup",
  PICKUP: "Pickup & Return fee",
  MAIL_IN: "Return shipping",
};

/**
 * The fee line for the chosen method, via the same handoffFee the server
 * recomputes with (it never trusts this figure). Null until it's known: no
 * method yet, or a Pickup address with no served state and ZIP.
 */
export function handoffLine(input: {
  method: FulfillmentMethod | null;
  state: string;
  zip: string;
  subtotalCents: number;
}): HandoffLine | null {
  if (input.method === null) return null;
  const fee = handoffFee({ method: input.method, state: input.state, zip: input.zip, orderSubtotalCents: input.subtotalCents });
  if (!fee) return null;
  return { label: HANDOFF_LABELS[input.method], feeCents: fee.feeCents, baseFeeCents: fee.baseFeeCents, waived: fee.waived };
}

/** The pricing with the Handoff Fee added to the total, like Rush. */
export function withHandoffFee(pricing: ComputedPricing, feeCents: number): ComputedPricing {
  if (feeCents === 0) return pricing;
  const totalCents = pricing.totalCents + feeCents;
  return { ...pricing, totalCents, price: formatTotal(totalCents, pricing.isMinimum) };
}
