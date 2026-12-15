// What stops Step 3's Continue button: the open panel's fields, checked the
// way submitOrder checks them (so the customer finds out here, not after
// uploading photos at Review). Pure: no React.

import { isValidUsPhone, isValidZip } from "@/features/orders/contact-rules";
import { calendarDateInLocalTime } from "@/features/orders/calendar-date";
import { availablePickupSlots, PICKUP_STATES } from "@/features/orders/pickup-window";
import type { OperatingHoursRow } from "@/features/settings/repositories/settings-repository";
import type { PickupAddress, ScheduleMethod } from "./booking-types";
import type { PickupSelection } from "./pickup-date-picker";

/** Pickup & Return access notes are capped here and again by submitOrder. */
export const ACCESS_NOTES_MAX = 500;

export const CHOOSE_METHOD_MESSAGE = "Choose how you'd like to hand off your pair.";

/** In the order they appear on the page, which is the order focus lands on. */
export const HANDOFF_FIELDS = ["street", "city", "state", "zip", "when", "phone", "notes"] as const;
export type HandoffField = (typeof HANDOFF_FIELDS)[number];
export type HandoffProblems = Partial<Record<HandoffField, string>>;

export interface HandoffInput {
  method: ScheduleMethod;
  address: PickupAddress;
  accessNotes: string;
  phone: string;
  /** The Meetup's or Pickup's date and slot. */
  selection: PickupSelection | null;
}

/** The open panel's problems by field; empty when it's valid. */
export function handoffProblems(input: HandoffInput, now: Date, hours: OperatingHoursRow[]): HandoffProblems {
  const { method, address } = input;
  const problems: HandoffProblems = {};

  if (method !== "MEETUP") {
    if (!address.address.trim()) problems.street = "Enter your street address.";
    if (!address.city.trim()) problems.city = "Enter your city.";
    if (!address.state) problems.state = "Choose your state.";
    else if (method === "PICKUP" && !(PICKUP_STATES as readonly string[]).includes(address.state)) {
      problems.state = "Pickup & Return covers NY, NJ and CT. Choose Mail-In for other states.";
    }
    if (!isValidZip(address.zip)) problems.zip = "Enter a 5-digit ZIP code.";
  }

  if (method !== "MAIL_IN") {
    if (!input.selection) problems.when = "Choose a date and time.";
    // The picker only offers bookable slots, but one can lapse while the form is open.
    else if (!availablePickupSlots(calendarDateInLocalTime(input.selection.date), now, hours).includes(input.selection.time)) {
      problems.when = "That time is no longer available. Choose another.";
    }
    if (!input.phone.trim()) problems.phone = "Enter your mobile number.";
    else if (!isValidUsPhone(input.phone)) problems.phone = "Enter a 10-digit US mobile number.";
  }

  if (method === "PICKUP" && input.accessNotes.length > ACCESS_NOTES_MAX) {
    problems.notes = `Keep the access notes under ${ACCESS_NOTES_MAX} characters.`;
  }
  return problems;
}

/** The first field with a problem, in page order. */
export function firstProblemField(problems: HandoffProblems): HandoffField | null {
  return HANDOFF_FIELDS.find((field) => problems[field] !== undefined) ?? null;
}

const REQUESTED_METHODS: Record<string, ScheduleMethod> = { meetup: "MEETUP", pickup: "PICKUP", "mail-in": "MAIL_IN" };

/** The method a `?method=` link names, when Settings has it on; otherwise null (nothing preselected). */
export function requestedHandoffMethod(
  param: string | null,
  on: { allowLocalMeetup: boolean; allowLocalDropOff: boolean; allowMailIn: boolean },
): ScheduleMethod | null {
  const requested = REQUESTED_METHODS[param ?? ""];
  if (!requested) return null;
  const enabled = { MEETUP: on.allowLocalMeetup, PICKUP: on.allowLocalDropOff, MAIL_IN: on.allowMailIn };
  return enabled[requested] ? requested : null;
}
