import { describe, expect, it } from "vitest";
import { DEFAULT_SITE_SETTINGS } from "@/features/orders/default-catalog";
import { availablePickupSlots } from "@/features/orders/pickup-window";
import { calendarDateInLocalTime } from "@/features/orders/calendar-date";
import { EMPTY_ADDRESS } from "./booking-types";
import { firstProblemField, handoffProblems, requestedHandoffMethod, type HandoffInput } from "./handoff-validation";

const hours = DEFAULT_SITE_SETTINGS.hours;
const NOW = new Date(2026, 11, 2, 12, 0); // a Wednesday, noon
const tomorrow = new Date(2026, 11, 3);
const slot = availablePickupSlots(calendarDateInLocalTime(tomorrow), NOW, hours)[0]!;
const address = { ...EMPTY_ADDRESS, address: "123 Main St", city: "Queens", state: "NY", zip: "11101" };

function input(overrides: Partial<HandoffInput>): HandoffInput {
  return { method: "PICKUP", address, accessNotes: "", phone: "(212) 555-0142", selection: { date: tomorrow, time: slot }, ...overrides };
}

describe("handoffProblems", () => {
  it("passes a complete Pickup & Return, Meetup and Mail-In", () => {
    expect(handoffProblems(input({}), NOW, hours)).toEqual({});
    expect(handoffProblems(input({ method: "MEETUP", address: EMPTY_ADDRESS }), NOW, hours)).toEqual({});
    expect(handoffProblems(input({ method: "MAIL_IN", address: { ...address, state: "TX" }, selection: null, phone: "" }), NOW, hours)).toEqual({});
  });

  it("flags every empty required Pickup & Return field, in page order", () => {
    const problems = handoffProblems(input({ address: EMPTY_ADDRESS, selection: null, phone: "" }), NOW, hours);
    expect(Object.keys(problems)).toEqual(["street", "city", "state", "zip", "when", "phone"]);
    expect(firstProblemField(problems)).toBe("street");
  });

  it("checks the ZIP, a 10-digit phone (a leading 1 is fine) and the 500-character access notes", () => {
    expect(handoffProblems(input({ address: { ...address, zip: "1110" } }), NOW, hours).zip).toBe("Enter a 5-digit ZIP code.");
    expect(handoffProblems(input({ phone: "555-0142" }), NOW, hours).phone).toBe("Enter a 10-digit US mobile number.");
    expect(handoffProblems(input({ phone: "1 (212) 555-0142" }), NOW, hours).phone).toBeUndefined();
    expect(handoffProblems(input({ accessNotes: "x".repeat(501) }), NOW, hours).notes).toContain("500");
  });

  it("sends Pickup & Return customers outside NY, NJ and CT to Mail-In", () => {
    expect(handoffProblems(input({ address: { ...address, state: "TX" } }), NOW, hours).state).toContain("Choose Mail-In");
  });

  it("refuses today and past dates: the earliest is tomorrow", () => {
    const today = handoffProblems(input({ selection: { date: new Date(2026, 11, 2), time: slot } }), NOW, hours);
    expect(today.when).toBe("That time is no longer available. Choose another.");
  });

  it("asks a Meetup only for the date, slot and phone, and Mail-In only for the address", () => {
    expect(Object.keys(handoffProblems(input({ method: "MEETUP", address: EMPTY_ADDRESS, selection: null, phone: "" }), NOW, hours))).toEqual(["when", "phone"]);
    expect(Object.keys(handoffProblems(input({ method: "MAIL_IN", address: EMPTY_ADDRESS }), NOW, hours))).toEqual(["street", "city", "state", "zip"]);
  });
});

describe("requestedHandoffMethod (?method=)", () => {
  const on = { allowLocalMeetup: true, allowLocalDropOff: true, allowMailIn: true };

  it("preselects the linked method when it's enabled", () => {
    expect(requestedHandoffMethod("meetup", on)).toBe("MEETUP");
    expect(requestedHandoffMethod("pickup", on)).toBe("PICKUP");
    expect(requestedHandoffMethod("mail-in", on)).toBe("MAIL_IN");
  });

  it("selects nothing when it's disabled, unknown or absent", () => {
    expect(requestedHandoffMethod("meetup", { ...on, allowLocalMeetup: false })).toBeNull();
    expect(requestedHandoffMethod("mail-in", { ...on, allowMailIn: false })).toBeNull();
    expect(requestedHandoffMethod("drop-off", on)).toBeNull();
    expect(requestedHandoffMethod(null, on)).toBeNull();
  });
});
