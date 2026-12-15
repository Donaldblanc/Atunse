import { describe, expect, it } from "vitest";
import {
  FREE_HANDOFF_THRESHOLD_CENTS,
  handoffFee,
  handoffFeeLine,
  handoffFeeNote,
  MAIL_IN_RETURN_CENTS,
  MEETUP_LOCATION,
  pickupZone,
  type PickupZone,
} from "./handoff-fees";

describe("pickupZone", () => {
  it.each<[string, string, PickupZone | null]>([
    ["NY", "10001", "MANHATTAN_BRONX_SI"],
    ["NY", "10301", "MANHATTAN_BRONX_SI"],
    ["NY", "10451", "MANHATTAN_BRONX_SI"],
    ["NY", "10499", "MANHATTAN_BRONX_SI"],
    ["NY", "11101", "QUEENS_BROOKLYN"],
    ["NY", "11201", "QUEENS_BROOKLYN"],
    ["NY", "11373", "QUEENS_BROOKLYN"],
    ["NY", "11411", "QUEENS_BROOKLYN"],
    ["NY", "11691", "QUEENS_BROOKLYN"],
    ["NY", "11004", "QUEENS_BROOKLYN"], // Glen Oaks, Queens
    ["NY", "11005", "QUEENS_BROOKLYN"], // Floral Park / Queens
    ["NY", "11021", "OUTSIDE_NYC"], // Great Neck: Nassau, not Queens (the "110" prefix is not Queens)
    ["NY", "11001", "OUTSIDE_NYC"],
    ["NY", "11501", "OUTSIDE_NYC"],
    ["NY", "11743", "OUTSIDE_NYC"],
    ["NY", "12207", "OUTSIDE_NYC"],
    ["NY", "10501", "OUTSIDE_NYC"], // Westchester: 105 is not 100-104
    ["NY", "11373-1234", "QUEENS_BROOKLYN"],
    ["ny", " 11373 ", "QUEENS_BROOKLYN"],
    ["NJ", "07030", "OUTSIDE_NYC"],
    ["CT", "06830", "OUTSIDE_NYC"],
    ["PA", "19103", null],
    ["CA", "90001", null],
    ["NY", "1137", null],
    ["NY", "", null],
  ])("%s %s is %s", (state, zip, zone) => {
    expect(pickupZone(state, zip)).toBe(zone);
  });

  it("has no zone for a missing state", () => {
    expect(pickupZone(null, "11373")).toBeNull();
  });
});

describe("handoffFee", () => {
  const pickup = (state: string, zip: string, orderSubtotalCents: number) => handoffFee({ method: "PICKUP", state, zip, orderSubtotalCents });

  it.each<[string, string, string, number, number, boolean]>([
    // [label, state, zip, subtotal, fee, waived]
    ["Queens under $100", "NY", "11373", 9999, 1000, false],
    ["Queens at $100", "NY", "11373", 10000, 0, true],
    ["Brooklyn over $100", "NY", "11201", 25000, 0, true],
    ["Manhattan under $100", "NY", "10001", 5000, 1500, false],
    ["Manhattan at $100", "NY", "10001", 10000, 0, true],
    ["Staten Island under $100", "NY", "10301", 9000, 1500, false],
    ["Long Island under $100", "NY", "11743", 9000, 2500, false],
    ["Long Island over $100 still pays", "NY", "11743", 30000, 2500, false],
    ["NJ under $100", "NJ", "07030", 5000, 2500, false],
    ["CT over $100 still pays", "CT", "06830", 50000, 2500, false],
  ])("Pickup, %s", (_label, state, zip, subtotal, fee, waived) => {
    const result = pickup(state, zip, subtotal)!;
    expect(result.feeCents).toBe(fee);
    expect(result.waived).toBe(waived);
  });

  it("keeps the base fee when it's waived", () => {
    expect(pickup("NY", "11373", 10000)).toEqual({ feeCents: 0, baseFeeCents: 1000, zone: "QUEENS_BROOKLYN", waived: true });
  });

  it("returns null for a Pickup address that isn't served", () => {
    expect(pickup("PA", "19103", 5000)).toBeNull();
    expect(pickup("NY", "", 5000)).toBeNull();
  });

  it("charges nothing for a Meetup, whatever the subtotal", () => {
    expect(handoffFee({ method: "MEETUP", state: null, zip: null, orderSubtotalCents: 3000 })).toEqual({ feeCents: 0, baseFeeCents: 0, zone: null, waived: false });
  });

  it.each([
    [9999, MAIL_IN_RETURN_CENTS, false],
    [FREE_HANDOFF_THRESHOLD_CENTS, 0, true],
    [40000, 0, true],
  ])("Mail-In on a $%i subtotal costs %i", (subtotal, fee, waived) => {
    expect(handoffFee({ method: "MAIL_IN", state: "CA", zip: "90001", orderSubtotalCents: subtotal })).toEqual({
      feeCents: fee,
      baseFeeCents: MAIL_IN_RETURN_CENTS,
      zone: null,
      waived,
    });
  });
});

describe("handoffFeeNote", () => {
  const note = (method: "PICKUP" | "MAIL_IN" | "MEETUP", state: string, zip: string, subtotal: number) =>
    handoffFeeNote({ method, state, zip, orderSubtotalCents: subtotal });

  it("tells a Queens customer under $100 how much more waives it", () => {
    expect(note("PICKUP", "NY", "11373", 5000)).toBe("Queens / Brooklyn: $10 pickup & return. Add $50 more to your order for free pickup.");
  });
  it("states a free NYC pickup", () => {
    expect(note("PICKUP", "NY", "11373", 10000)).toBe("Free pickup & return in Queens / Brooklyn on orders of $100+.");
  });
  it("states the Outside NYC fee without a waiver offer", () => {
    expect(note("PICKUP", "NJ", "07030", 20000)).toBe("Outside NYC: $25 pickup & return.");
  });
  it("covers Mail-In and Meetup", () => {
    expect(note("MAIL_IN", "CA", "90001", 7550)).toBe("Return shipping: $15. Add $24.50 more to your order for free return shipping.");
    expect(note("MAIL_IN", "CA", "90001", 10000)).toBe("Free return shipping on orders of $100+.");
    expect(note("MEETUP", "", "", 1000)).toBe("No fee for a Local Meetup.");
  });
  it("has no note for an unserved Pickup address", () => {
    expect(note("PICKUP", "PA", "19103", 5000)).toBeNull();
  });
});

describe("handoffFeeLine", () => {
  it.each([
    ["PICKUP" as const, { feeCents: 1000, waived: false }, "Pickup & return: $10"],
    ["PICKUP" as const, { feeCents: 0, waived: true }, "Pickup & return: FREE (orders $100+)"],
    ["MAIL_IN" as const, { feeCents: 0, waived: true }, "Return shipping: FREE (orders $100+)"],
    ["MAIL_IN" as const, { feeCents: 1500, waived: false }, "Return shipping: $15"],
    ["MEETUP" as const, { feeCents: 0, waived: false }, null],
  ])("%s %j", (method, fee, line) => {
    expect(handoffFeeLine(method, fee)).toBe(line);
  });
});

describe("MEETUP_LOCATION", () => {
  it("points the maps link at the same address", () => {
    expect(MEETUP_LOCATION.mapsUrl).toContain("90-15+Queens+Blvd+Elmhurst+NY+11373");
  });
});
