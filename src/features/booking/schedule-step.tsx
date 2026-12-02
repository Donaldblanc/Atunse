"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, ExternalLink, MapPin, Package, Truck, TriangleAlert, type LucideIcon } from "lucide-react";
import { PickupDatePicker, type PickupSelection } from "./pickup-date-picker";
import type { PickupAddress, ScheduleMethod } from "./booking-types";
import { ACCESS_NOTES_MAX, CHOOSE_METHOD_MESSAGE, firstProblemField, handoffProblems, type HandoffField } from "./handoff-validation";
import { FULFILLMENT_LABELS, type FulfillmentMethod } from "@/features/orders/domain";
import {
  FREE_HANDOFF_THRESHOLD_CENTS,
  handoffFeeNote,
  MAIL_IN_RETURN_CENTS,
  MEETUP_LOCATION,
  PICKUP_ZONE_FEE_CENTS,
} from "@/features/orders/handoff-fees";
import { PICKUP_STATES, US_STATES, windowSummary } from "@/features/orders/pickup-window";
import { Money } from "@/shared/money/money";
import { useSiteData } from "./site-data-context";

const dollars = (cents: number) => Money.fromCents(cents).format();

/** The price line on each option card, built from the fee constants the server also uses. */
const PRICE_LINES: Record<FulfillmentMethod, string> = {
  MEETUP: "Free",
  PICKUP: `from ${dollars(Math.min(...Object.values(PICKUP_ZONE_FEE_CENTS)))} · Free in NYC on ${dollars(FREE_HANDOFF_THRESHOLD_CENTS)}+`,
  MAIL_IN: `${dollars(MAIL_IN_RETURN_CENTS)} return · Free on ${dollars(FREE_HANDOFF_THRESHOLD_CENTS)}+`,
};

const OPTIONS: { method: FulfillmentMethod; Icon: LucideIcon; blurb: string }[] = [
  { method: "MEETUP", Icon: MapPin, blurb: "Meet DJ at his spot in Elmhurst, Queens." },
  { method: "PICKUP", Icon: Truck, blurb: "DJ collects from your address (NY / NJ / CT) and brings them back." },
  { method: "MAIL_IN", Icon: Package, blurb: "Ship them to us. We ship them back when they're done." },
];

function FieldError({ field, error }: { field: HandoffField; error: string | undefined }) {
  return error ? (
    <span className="booking-page-field-error" id={`handoff-${field}-error`}>
      {error}
    </span>
  ) : null;
}

function Field({ field, label, optional, error, children }: { field: HandoffField; label: string; optional?: boolean; error: string | undefined; children: ReactNode }) {
  return (
    <div className="booking-page-field">
      <label htmlFor={`handoff-${field}`}>
        {label}
        {optional ? (
          " (optional)"
        ) : (
          <span className="booking-page-required" aria-hidden="true">
            {" "}
            *
          </span>
        )}
      </label>
      {children}
      <FieldError field={field} error={error} />
    </div>
  );
}

export function ScheduleStep({
  method,
  onSelectMethod,
  pickupAddress,
  onChangePickupAddress,
  accessNotes,
  onChangeAccessNotes,
  phone,
  onChangePhone,
  pickupSelection,
  onConfirmPickup,
  mailInDate,
  onChangeMailInDate,
  orderSubtotalCents,
  onContinue,
}: {
  method: ScheduleMethod | null;
  onSelectMethod: (method: ScheduleMethod) => void;
  pickupAddress: PickupAddress;
  onChangePickupAddress: (address: PickupAddress) => void;
  accessNotes: string;
  onChangeAccessNotes: (notes: string) => void;
  /** The booking's one phone number (Step 4 shows the same value). */
  phone: string;
  onChangePhone: (phone: string) => void;
  /** The Meetup's or Pickup & Return's date and slot. */
  pickupSelection: PickupSelection | null;
  onConfirmPickup: (selection: PickupSelection) => void;
  mailInDate: PickupSelection | null;
  onChangeMailInDate: (selection: PickupSelection) => void;
  /** Services + add-ons before Rush and the fee: the free-handoff threshold is measured against it. */
  orderSubtotalCents: number;
  onContinue: () => void;
}) {
  const { hours, allowLocalMeetup, allowLocalDropOff, allowMailIn } = useSiteData().settings;
  const [attempted, setAttempted] = useState(false);
  const enabled: Record<FulfillmentMethod, boolean> = { MEETUP: allowLocalMeetup, PICKUP: allowLocalDropOff, MAIL_IN: allowMailIn };
  const problems = method === null ? {} : handoffProblems({ method, address: pickupAddress, accessNotes, phone, selection: pickupSelection }, new Date(), hours);
  const shown = attempted ? problems : {};
  const hasProblems = Object.keys(problems).length > 0;
  const statusMessage = !attempted ? null : method === null ? CHOOSE_METHOD_MESSAGE : hasProblems ? "Check the highlighted fields to continue." : null;
  const summary = windowSummary(hours);

  function select(next: ScheduleMethod) {
    setAttempted(false);
    onSelectMethod(next);
    // Pickup & Return only serves NY, NJ and CT: a state picked for Mail-In doesn't carry over.
    if (next === "PICKUP" && !(PICKUP_STATES as readonly string[]).includes(pickupAddress.state)) {
      onChangePickupAddress({ ...pickupAddress, state: "" });
    }
  }

  function fieldProps(field: HandoffField) {
    const id = `handoff-${field}`;
    const error = shown[field];
    return { id, "aria-invalid": error ? true : undefined, "aria-describedby": error ? `${id}-error` : undefined };
  }

  const phoneField = (
    <div className="booking-page-form-grid">
      <Field field="phone" label="Mobile number" error={shown.phone}>
        <input
          {...fieldProps("phone")}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          required
          placeholder="e.g. (123) 456-7890"
          value={phone}
          onChange={(e) => onChangePhone(e.target.value)}
        />
      </Field>
    </div>
  );

  const whenField = (label: string) => (
    <div className="booking-page-form-grid">
      <div className="booking-page-field">
        <span id="handoff-when-label">
          {label}
          <span className="booking-page-required" aria-hidden="true">
            {" "}
            *
          </span>
        </span>
        <PickupDatePicker selection={pickupSelection} onConfirm={onConfirmPickup} triggerProps={{ ...fieldProps("when"), "aria-labelledby": "handoff-when-label handoff-when" }} />
        <FieldError field="when" error={shown.when} />
        {summary && <span className="booking-page-field-caption">Times are between {summary}, New York time. Earliest date is tomorrow.</span>}
      </div>
    </div>
  );

  const addressFields = (
    <>
      <div className="booking-page-form-grid">
        <Field field="street" label="Street" error={shown.street}>
          <input
            {...fieldProps("street")}
            type="text"
            autoComplete="address-line1"
            required
            placeholder="e.g. 123 Main St"
            value={pickupAddress.address}
            onChange={(e) => onChangePickupAddress({ ...pickupAddress, address: e.target.value })}
          />
        </Field>
        <div className="booking-page-field">
          <label htmlFor="handoff-apt">Apt, suite, etc. (optional)</label>
          <input
            id="handoff-apt"
            type="text"
            autoComplete="address-line2"
            placeholder="e.g. Apt 4B"
            value={pickupAddress.apt}
            onChange={(e) => onChangePickupAddress({ ...pickupAddress, apt: e.target.value })}
          />
        </div>
      </div>
      <div className="booking-page-form-grid booking-page-form-grid-thirds">
        <Field field="city" label="City" error={shown.city}>
          <input
            {...fieldProps("city")}
            type="text"
            autoComplete="address-level2"
            required
            placeholder="e.g. New York"
            value={pickupAddress.city}
            onChange={(e) => onChangePickupAddress({ ...pickupAddress, city: e.target.value })}
          />
        </Field>
        <Field field="state" label="State" error={shown.state}>
          <select
            {...fieldProps("state")}
            autoComplete="address-level1"
            required
            value={pickupAddress.state}
            onChange={(e) => onChangePickupAddress({ ...pickupAddress, state: e.target.value })}
          >
            <option value="" disabled>
              Select
            </option>
            {(method === "PICKUP" ? PICKUP_STATES : US_STATES).map((state) => (
              <option key={state}>{state}</option>
            ))}
          </select>
        </Field>
        <Field field="zip" label="ZIP" error={shown.zip}>
          <input
            {...fieldProps("zip")}
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            required
            placeholder="e.g. 10001"
            value={pickupAddress.zip}
            onChange={(e) => onChangePickupAddress({ ...pickupAddress, zip: e.target.value })}
          />
        </Field>
      </div>
    </>
  );

  // Live under the form: the fee for the address typed so far, and how to waive it.
  let feeNote: string | null = null;
  if (method === "PICKUP") {
    const outsideArea = pickupAddress.state !== "" && !(PICKUP_STATES as readonly string[]).includes(pickupAddress.state);
    feeNote = outsideArea
      ? "Pickup & Return covers NY, NJ and CT. Choose Mail-In for other states."
      : (handoffFeeNote({ method, state: pickupAddress.state, zip: pickupAddress.zip, orderSubtotalCents }) ??
        "Choose your state and enter your ZIP to see your Pickup & Return fee.");
  } else if (method === "MAIL_IN") {
    feeNote = handoffFeeNote({ method, state: "", zip: "", orderSubtotalCents });
  } else if (method === "MEETUP") {
    feeNote = handoffFeeNote({ method, state: "", zip: "", orderSubtotalCents });
  }

  return (
    <>
      <div className="booking-page-section-head">
        <p className="booking-page-step-eyebrow">STEP 3 OF 5</p>
        <h2 id="handoff-heading">How should we get your pair?</h2>
        <p>Pick one. We&rsquo;ll only ask for what that option needs.</p>
      </div>

      <div className="booking-page-handoff-grid" role="radiogroup" aria-labelledby="handoff-heading" aria-invalid={statusMessage && method === null ? true : undefined} aria-describedby={statusMessage && method === null ? "schedule-step-warning" : undefined}>
        {OPTIONS.filter((option) => enabled[option.method]).map(({ method: value, Icon, blurb }) => (
          <label key={value} className="booking-page-shipping-card booking-page-handoff-card" data-active={method === value}>
            <input
              type="radio"
              name="handoff-method"
              className="landing-visually-hidden"
              value={value}
              checked={method === value}
              onChange={() => select(value)}
            />
            <Icon size={20} aria-hidden="true" />
            <span>
              <strong>{FULFILLMENT_LABELS[value]}</strong>
              <span>{blurb}</span>
              <span className="booking-page-handoff-price">{PRICE_LINES[value]}</span>
            </span>
          </label>
        ))}
      </div>

      {method === "MEETUP" && (
        <div className="booking-page-handoff-panel">
          <div className="booking-page-info-box">
            <MapPin size={16} aria-hidden="true" />
            <span>
              <strong>
                {MEETUP_LOCATION.line1}, {MEETUP_LOCATION.city}, {MEETUP_LOCATION.state} {MEETUP_LOCATION.zip}
              </strong>
              <br />
              <a href={MEETUP_LOCATION.mapsUrl} target="_blank" rel="noopener noreferrer" className="booking-page-agreement-link">
                Open in Google Maps
                <ExternalLink size={13} aria-hidden="true" />
                <span className="landing-visually-hidden"> (opens in a new tab)</span>
              </a>
            </span>
          </div>
          {whenField("Date & time")}
          {phoneField}
        </div>
      )}

      {method === "PICKUP" && (
        <div className="booking-page-handoff-panel">
          {addressFields}
          {whenField("Pickup date & window")}
          {phoneField}
          <div className="booking-page-form-grid">
            <Field field="notes" label="Access notes" optional error={shown.notes}>
              <textarea
                {...fieldProps("notes")}
                maxLength={ACCESS_NOTES_MAX}
                placeholder="e.g. Doorman building, call on arrival"
                value={accessNotes}
                onChange={(e) => onChangeAccessNotes(e.target.value)}
              />
            </Field>
          </div>
        </div>
      )}

      {method === "MAIL_IN" && (
        <div className="booking-page-handoff-panel">
          <div className="booking-page-section-head booking-page-section-head-tight">
            <p className="booking-page-step-eyebrow" style={{ margin: 0 }}>
              RETURN SHIPPING ADDRESS
            </p>
          </div>
          {addressFields}
          <div className="booking-page-section-head booking-page-section-head-tight">
            <p className="booking-page-step-eyebrow" style={{ margin: 0 }}>
              PREFERRED MAIL-IN DATE (OPTIONAL)
            </p>
          </div>
          <PickupDatePicker selection={mailInDate} onConfirm={onChangeMailInDate} mode="date" label="mail-in" />
        </div>
      )}

      <p className="booking-page-form-notice" id="handoff-fee-note" role="status" aria-live="polite">
        {feeNote}
      </p>

      <button
        type="button"
        className="landing-btn-primary booking-page-continue-btn"
        onClick={() => {
          const first = firstProblemField(problems);
          if (method === null || first !== null) {
            setAttempted(true);
            if (first !== null) document.getElementById(`handoff-${first}`)?.focus();
            else document.querySelector<HTMLInputElement>('input[name="handoff-method"]')?.focus();
            return;
          }
          onContinue();
        }}
        aria-describedby={statusMessage ? "schedule-step-warning" : undefined}
      >
        Continue to your info
        <ArrowRight size={14} aria-hidden="true" />
      </button>
      {/* Always in the page, so screen readers announce the warning when it appears. */}
      <p className="booking-page-form-warning" id="schedule-step-warning" role="status" aria-live="polite">
        {statusMessage && (
          <>
            <TriangleAlert size={14} aria-hidden="true" />
            {statusMessage}
          </>
        )}
      </p>
    </>
  );
}
