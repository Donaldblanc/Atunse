import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG as C } from "@/features/orders/default-catalog";
import { estimateBundleItems, estimateItem, estimateOrder, MATERIALS, RUSH_FEE_CENTS, type Catalog } from "@/features/orders/service-catalog";

const RUSH_FEE = RUSH_FEE_CENTS / 100;
const SUEDE_FEE = 10;
import { addOnLines, computeMultiServicePricing, handoffLine, pricedLineForService, withHandoffFee } from "./pricing";
import { bookingBundles, pricedLineForBundle } from "./services-data";

const BOOKING_BUNDLES = bookingBundles(C, new Date("2026-11-01T00:00:00Z"));

const standardClean = pricedLineForService(C, "standard");
const premiumClean = pricedLineForService(C, "premium");
const oxidation = pricedLineForService(C, "oxidation");
const painting = pricedLineForService(C, "painting");
const revivalPack = pricedLineForBundle(BOOKING_BUNDLES.find((b) => b.id === "fresh-three")!);

describe("computeMultiServicePricing", () => {
  it("returns a 'no service selected' placeholder for an empty selection", () => {
    const result = computeMultiServicePricing([], "", false);
    expect(result).toEqual({ name: "No service selected", totalCents: 0, subtotalCents: 0, isMinimum: false, price: "$0", priceNote: undefined });
  });

  it("prices a single flat service with no material or rush", () => {
    const result = computeMultiServicePricing([standardClean], "", false);
    expect(result.name).toBe("Standard Clean");
    expect(result.price).toBe("$30");
    expect(result.priceNote).toBe("Suede pairs add $10");
  });

  it("adds the suede fee only when the material is actually Suede", () => {
    const notSuede = computeMultiServicePricing([standardClean], "Canvas", false);
    expect(notSuede.price).toBe("$30");

    const suede = computeMultiServicePricing([standardClean], "Suede", false);
    expect(suede.price).toBe("$40");
    expect(suede.priceNote).toBe("Includes +$10 Suede fee");
  });

  it("never applies the suede fee to a service without a suede fee", () => {
    const result = computeMultiServicePricing([oxidation], "Suede", false);
    expect(result.price).toBe("$25+");
    expect(result.priceNote).toBe("Sole from $40");
  });

  it("adds the rush fee on top of the base price", () => {
    const result = computeMultiServicePricing([standardClean], "Canvas", true);
    expect(result.price).toBe("$50"); // $30 base + $20 rush
    expect(result.priceNote).toBe(`Suede pairs add $10 · +$${RUSH_FEE} rush`);
  });

  it("adds the rush fee with no suede-fee note for a service that doesn't carry one", () => {
    const result = computeMultiServicePricing([oxidation], "Canvas", true);
    expect(result.priceNote).toBe(`Sole from $40 · +$${RUSH_FEE} rush`);
  });

  it("stacks suede and rush together", () => {
    const result = computeMultiServicePricing([standardClean], "Suede", true);
    expect(result.price).toBe(`$${30 + SUEDE_FEE + RUSH_FEE}`);
    expect(result.priceNote).toBe(`Includes +$${SUEDE_FEE} Suede fee · +$${RUSH_FEE} rush`);
  });

  it("combines multiple additive services into one name and summed price", () => {
    const result = computeMultiServicePricing([premiumClean, oxidation, painting], "Canvas", false);
    expect(result.name).toBe("Premium Clean + Oxidation Restoration + Sneaker Painting & Dyeing");
    // 50 (premium) + 25 (oxidation's leading number) + 40 (painting) = 115
    expect(result.price).toBe("$115+");
  });

  it("preserves a non-suede service's own priceNote alongside the generated notes", () => {
    const result = computeMultiServicePricing([oxidation], "Canvas", false);
    expect(result.priceNote).toBe("Sole from $40");
  });

  it("drops a suedeFee service's own priceNote in favor of the generated suede note (no duplicate)", () => {
    const result = computeMultiServicePricing([standardClean], "Suede", false);
    expect(result.priceNote).toBe("Includes +$10 Suede fee");
  });

  it("charges the suede fee once even when several selected services carry it", () => {
    const result = computeMultiServicePricing([standardClean, premiumClean], "Suede", false);
    expect(result.price).toBe(`$${30 + 50 + SUEDE_FEE}`);
    expect(result.priceNote).toBe(`Includes +$${SUEDE_FEE} Suede fee`);
  });

  it("appends a trailing '+' only when a range-priced service is in the mix", () => {
    const allFlat = computeMultiServicePricing([standardClean, premiumClean], "Canvas", false);
    expect(allFlat.price).toBe("$80");

    const withRange = computeMultiServicePricing([standardClean, oxidation], "Canvas", false);
    expect(withRange.price).toBe("$55+");
  });

  it("prices a bundle the same way a flat-priced service prices, rush included", () => {
    const result = computeMultiServicePricing([revivalPack], "", true);
    expect(result.name).toBe("The Fresh Three");
    expect(result.price).toBe(`$${135 + RUSH_FEE}`);
    expect(result.priceNote).toBe(`+$${RUSH_FEE} rush`);
  });
});

// The booking summary and the server must never disagree about a total:
// check every valid selection (at most one cleaning tier) × material × rush.
describe("client total vs server estimate", () => {
  const subsets = (ids: string[]) => ids.reduce<string[][]>((sets, id) => [...sets, ...sets.map((set) => [...set, id])], [[]]);
  const cleaning = C.services.filter((s) => s.isCleaningTier).map((s) => s.id);
  const stackable = C.services.filter((s) => !s.isCleaningTier && !s.isAddOn).map((s) => s.id);
  const addOnSets = subsets(C.services.filter((s) => s.isAddOn).map((s) => s.id));
  // Every main selection the Service step allows, with every set of Add-ons.
  const selections = [null, ...cleaning]
    .flatMap((tier) => subsets(stackable).map((set) => [...(tier ? [tier] : []), ...set]))
    .filter((ids) => ids.length > 0)
    .flatMap((main) => addOnSets.map((addOns) => ({ main, addOns })));

  it.each(selections.map((s) => [[...s.main, ...s.addOns].join(" + "), s] as const))("%s", (_label, { main, addOns }) => {
    for (const material of [...MATERIALS, ""]) {
      for (const rush of [false, true]) {
        const client = computeMultiServicePricing(main.map((id) => pricedLineForService(C, id)), material, rush, addOnLines(C, [addOns]));
        const item = estimateItem(C, { serviceIds: [...main, ...addOns], material: material === "" ? null : (material as (typeof MATERIALS)[number]) });
        const server = estimateOrder({ items: [item], rush, handoffFeeCents: 0 });
        expect(client.totalCents).toBe(server.estimate.cents);
        expect(client.isMinimum).toBe(server.isMinimum);
        expect(client.price.endsWith("+")).toBe(server.isMinimum);
      }
    }
  });
});

describe("client Bundle total vs server estimate", () => {
  const perPair = [[], ["laces"], ["deodorizing", "waterproofing"]];

  it.each(BOOKING_BUNDLES.map((bundle) => [bundle.name, bundle] as const))("%s", (_label, bundle) => {
    for (const rush of [false, true]) {
      for (const addOnIdsByPair of [[[], [], []], perPair]) {
        const client = computeMultiServicePricing([pricedLineForBundle(bundle)], "", rush, addOnLines(C, addOnIdsByPair));
        const server = estimateOrder({ items: estimateBundleItems(C, bundle.id, addOnIdsByPair), rush, handoffFeeCents: 0 });
        expect(client.totalCents).toBe(server.estimate.cents);
        expect(client.isMinimum).toBe(server.isMinimum);
      }
    }
  });
});

describe("addOnLines", () => {
  it("labels each Add-on with its pair only when there's more than one pair", () => {
    expect(addOnLines(C, [["laces"]]).map((l) => l.name)).toEqual(["Lace Replacement"]);
    expect(addOnLines(C, [[], ["laces"], ["waterproofing"]]).map((l) => [l.name, l.baseCents])).toEqual([
      ["Lace Replacement · Pair 2", 1500],
      ["Waterproof Seal · Pair 3", 500],
    ]);
  });

  it("leaves the selection's name to its main Services", () => {
    expect(computeMultiServicePricing([premiumClean], "", false, addOnLines(C, [["laces"]]))).toMatchObject({
      name: "Premium Clean",
      price: "$65",
    });
  });
});

describe("a Suede fee the owner set", () => {
  const catalog: Catalog = { ...C, services: C.services.map((s) => (s.id === "painting" ? { ...s, suedeFeeCents: 2500 } : s)) };

  it("charges the largest fee among the selected services, once, and matches the server", () => {
    const lines = ["standard", "painting"].map((id) => pricedLineForService(catalog, id));
    const client = computeMultiServicePricing(lines, "Suede", false);
    expect(client.priceNote).toBe("Includes +$25 Suede fee");
    const server = estimateOrder({ items: [estimateItem(catalog, { serviceIds: ["standard", "painting"], material: "Suede" })], rush: false, handoffFeeCents: 0 });
    expect(client.totalCents).toBe(server.estimate.cents);
    expect(client.totalCents).toBe(3000 + 4000 + 2500);
  });
});

describe("Handoff Fee in the summary", () => {
  it("measures the subtotal before Rush: services, add-ons and the Suede fee", () => {
    const pricing = computeMultiServicePricing([standardClean], "Suede", true, addOnLines(C, [["laces"]]));
    expect(pricing.subtotalCents).toBe(3000 + 1000 + 1500);
    expect(pricing.totalCents).toBe(pricing.subtotalCents + RUSH_FEE_CENTS);
  });

  it("is a Meetup's free line, and nothing until a method (or a served Pickup address) is known", () => {
    expect(handoffLine({ method: "MEETUP", state: "", zip: "", subtotalCents: 3000 })).toEqual({ label: "Local Meetup", feeCents: 0, baseFeeCents: 0, waived: false });
    expect(handoffLine({ method: null, state: "NY", zip: "11101", subtotalCents: 3000 })).toBeNull();
    expect(handoffLine({ method: "PICKUP", state: "NY", zip: "111", subtotalCents: 3000 })).toBeNull();
  });

  it("charges the zone's fee on a small Pickup order and adds it to the total", () => {
    const pricing = computeMultiServicePricing([standardClean], "Canvas", false);
    const line = handoffLine({ method: "PICKUP", state: "NY", zip: "11101", subtotalCents: pricing.subtotalCents });
    expect(line).toEqual({ label: "Pickup & Return fee", feeCents: 1000, baseFeeCents: 1000, waived: false });
    expect(withHandoffFee(pricing, line!.feeCents)).toMatchObject({ totalCents: 4000, price: "$40" });
  });

  it("waives an NYC Pickup at $100+ (base fee kept for the strike-through) but not Outside NYC", () => {
    const big = computeMultiServicePricing([premiumClean, painting], "Canvas", false); // $90
    expect(handoffLine({ method: "PICKUP", state: "NY", zip: "11101", subtotalCents: 10000 })).toMatchObject({ feeCents: 0, baseFeeCents: 1000, waived: true });
    expect(handoffLine({ method: "PICKUP", state: "NJ", zip: "07030", subtotalCents: 10000 })).toMatchObject({ feeCents: 2500, waived: false });
    expect(big.subtotalCents).toBe(9000);
    expect(handoffLine({ method: "PICKUP", state: "NY", zip: "11101", subtotalCents: big.subtotalCents })).toMatchObject({ waived: false });
  });

  it("charges Mail-In return shipping under $100 and waives it at $100", () => {
    expect(handoffLine({ method: "MAIL_IN", state: "", zip: "", subtotalCents: 9999 })).toEqual({ label: "Return shipping", feeCents: 1500, baseFeeCents: 1500, waived: false });
    expect(handoffLine({ method: "MAIL_IN", state: "", zip: "", subtotalCents: 10000 })).toMatchObject({ feeCents: 0, baseFeeCents: 1500, waived: true });
  });

  it("keeps a minimum total's '+' when the fee is added", () => {
    const pricing = computeMultiServicePricing([standardClean, oxidation], "Canvas", false);
    expect(withHandoffFee(pricing, 1500).price).toBe("$70+");
    expect(withHandoffFee(pricing, 0)).toBe(pricing);
  });

  it("matches the server: subtotal and total with a fee", () => {
    const item = estimateItem(C, { serviceIds: ["standard", "laces"], material: null });
    const client = computeMultiServicePricing([standardClean], "", false, addOnLines(C, [["laces"]]));
    const server = estimateOrder({ items: [item], rush: false, handoffFeeCents: 1000 });
    expect(withHandoffFee(client, 1000).totalCents).toBe(server.estimate.cents);
  });
});
