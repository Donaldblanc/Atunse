import { describe, expect, it } from "vitest";
import type { Order } from "./domain";
import { rescheduledEmail, returnBookedEmail } from "./visit-emails";

const was = { startsAt: new Date("2026-10-03T20:30:00Z"), endsAt: new Date("2026-10-03T21:00:00Z") };
const now = { startsAt: new Date("2026-10-04T20:30:00Z"), endsAt: new Date("2026-10-04T21:00:00Z") };
const base = { number: 1008, contactName: "Jordan", contactEmail: "j@example.com" };

const pickup: Pick<Order, "number" | "contactName" | "contactEmail" | "fulfillment"> = {
  ...base,
  fulfillment: { method: "PICKUP", address: { line1: "1 Main St", line2: null, city: "Brooklyn", state: "NY", zip: "11201" }, date: "2026-10-03", slot: "4:30 PM – 5:00 PM", accessNotes: null },
};
const meetup: typeof pickup = { ...base, fulfillment: { method: "MEETUP", date: "2026-10-03", slot: "4:30 PM – 5:00 PM" } };

describe("visit emails", () => {
  it("name the customer's address for a Pickup & Return", () => {
    expect(rescheduledEmail(pickup, "COLLECTION", was, now).body).toContain("Address: 1 Main St, Brooklyn, NY 11201");
    expect(returnBookedEmail(pickup, now).body).toContain("Address: 1 Main St, Brooklyn, NY 11201");
  });

  it("name the Local Meetup spot for a Meetup", () => {
    expect(rescheduledEmail(meetup, "COLLECTION", was, now).body).toContain("Address: 90-15 Queens Blvd, Elmhurst, NY 11373");
    expect(returnBookedEmail(meetup, now).body).toContain("Address: 90-15 Queens Blvd, Elmhurst, NY 11373");
  });
});
