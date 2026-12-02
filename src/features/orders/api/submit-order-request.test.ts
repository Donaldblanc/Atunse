import { describe, expect, it } from "vitest";
import { fulfillmentAddress } from "../domain";
import { parseSubmitOrderRequest } from "./submit-order-request";

const body = {
  policyAccepted: true,
  contact: { name: "Jordan Smith", email: "customer@example.com", phone: "2125550142", birthMonth: 3, birthYear: 1990 },
  fulfillment: {
    method: "PICKUP",
    address: { line1: "123 Main St", city: "New York", state: "NY", zip: "10001" },
    date: "2026-10-03",
    slot: "4:30 PM – 5:00 PM",
  },
  rush: false,
  items: [{ brand: "Nike", material: "Leather", serviceIds: ["standard"], photoKeys: ["bookings/x/0.jpg"] }],
};

const key = "3c1f0e2a-7d4b-4a8e-9f6c-1b2d3e4f5a6b";

describe("parseSubmitOrderRequest", () => {
  it("parses a pickup booking and normalizes missing optionals to null", () => {
    const result = parseSubmitOrderRequest(body, key);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.submissionKey).toBe(key);
    expect(result.value.items[0]!.notes).toBeNull();
    expect(result.value.bundleId).toBeNull();
    expect(fulfillmentAddress(result.value.fulfillment)!.line2).toBeNull();
  });

  it("parses a mail-in booking without a preferred date", () => {
    const result = parseSubmitOrderRequest(
      { ...body, fulfillment: { method: "MAIL_IN", address: body.fulfillment.address } },
      null,
    );
    expect(result.ok && result.value.fulfillment).toMatchObject({ method: "MAIL_IN", preferredDate: null });
  });

  it("parses a Local Meetup booking: no address, and no fee taken from the client", () => {
    const result = parseSubmitOrderRequest(
      { ...body, handoffFeeCents: 0, fulfillment: { method: "MEETUP", date: "2026-10-03", slot: "4:30 PM – 5:00 PM", handoffFeeCents: 0 } },
      null,
    );
    expect(result.ok && result.value.fulfillment).toEqual({ method: "MEETUP", date: "2026-10-03", slot: "4:30 PM – 5:00 PM" });
    expect(result.ok && result.value).not.toHaveProperty("handoffFeeCents");
  });

  it("parses a pickup's access notes, null when absent", () => {
    const noted = parseSubmitOrderRequest({ ...body, fulfillment: { ...body.fulfillment, accessNotes: "Gate code 1234" } }, null);
    expect(noted.ok && noted.value.fulfillment).toMatchObject({ method: "PICKUP", accessNotes: "Gate code 1234" });
    const bare = parseSubmitOrderRequest(body, null);
    expect(bare.ok && bare.value.fulfillment).toMatchObject({ method: "PICKUP", accessNotes: null });
  });

  it("rejects a fulfillment method that doesn't exist (there is no drop-off)", () => {
    const result = parseSubmitOrderRequest({ ...body, fulfillment: { ...body.fulfillment, method: "DROP_OFF" } }, null);
    expect(result.ok).toBe(false);
  });

  it("passes the acknowledged terms through, and treats a body without them as none acknowledged", () => {
    const withTerms = parseSubmitOrderRequest({ ...body, acknowledgedTerms: ["pricing"], termsVersion: "2026-09-27-v1" }, null);
    expect(withTerms.ok && withTerms.value).toMatchObject({ acknowledgedTerms: ["pricing"], termsVersion: "2026-09-27-v1" });
    const without = parseSubmitOrderRequest(body, null);
    expect(without.ok && without.value).toMatchObject({ acknowledgedTerms: [], termsVersion: "" });
  });

  it.each([
    ["a missing birth month and year", { name: "J", email: "a@b.co", phone: "2125550142" }],
    ["a birth month of 13", { ...body.contact, birthMonth: 13 }],
    ["a birth month given as text", { ...body.contact, birthMonth: "3" }],
    ["a fractional birth year", { ...body.contact, birthYear: 1990.5 }],
  ])("rejects %s", (_label, contact) => {
    expect(parseSubmitOrderRequest({ ...body, contact }, null).ok).toBe(false);
  });

  it("passes the birth month and year through (submitOrder enforces 18+)", () => {
    const result = parseSubmitOrderRequest(body, null);
    expect(result.ok && result.value.contact).toMatchObject({ birthMonth: 3, birthYear: 1990 });
  });

  it("names the offending field", () => {
    const result = parseSubmitOrderRequest({ ...body, policyAccepted: "yes" }, null);
    expect(result).toEqual({ ok: false, error: expect.stringContaining("policyAccepted") });
  });

  it("ignores any client-sent price", () => {
    const result = parseSubmitOrderRequest({ ...body, estimateCents: 1, items: [{ ...body.items[0], priceCents: 1 }] }, null);
    expect(result.ok).toBe(true);
    expect(JSON.stringify(result)).not.toContain("priceCents");
  });

  it("parses a three-pair Bundle", () => {
    const pair = { ...body.items[0], serviceIds: [] };
    const result = parseSubmitOrderRequest({ ...body, bundleId: "fresh-three", items: [pair, pair, pair] }, null);
    expect(result.ok && result.value).toMatchObject({ bundleId: "fresh-three", items: { length: 3 } });
  });

  it("rejects no pairs, or more pairs than a Bundle holds", () => {
    expect(parseSubmitOrderRequest({ ...body, items: [] }, null).ok).toBe(false);
    expect(parseSubmitOrderRequest({ ...body, items: Array(4).fill(body.items[0]) }, null).ok).toBe(false);
  });

  it("rejects a non-UUID Idempotency-Key", () => {
    expect(parseSubmitOrderRequest(body, "retry-please")).toEqual({ ok: false, error: expect.stringContaining("UUID") });
  });

  it("still accepts the pre-Bundle single `item` body from tabs loaded before the deploy", () => {
    const { items: _items, bundleId: _bundle, ...rest } = body as Record<string, unknown>;
    const legacy = { ...rest, item: (body as { items: unknown[] }).items[0] };
    const result = parseSubmitOrderRequest(legacy, null);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.bundleId).toBeNull();
    expect(result.value.items).toHaveLength(1);
  });
});
