import { renderToStaticMarkup } from "react-dom/server";
import { Sparkles } from "lucide-react";
import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG, DEFAULT_SITE_SETTINGS } from "@/features/orders/default-catalog";
import { BOOKING_ACKNOWLEDGMENTS } from "@/features/orders/booking-terms";
import { PRIVACY_POLICY, TERMS_AGREEMENT } from "@/shared/legal-documents";
import { EMPTY_ADDRESS, EMPTY_CONTACT, EMPTY_PAIR } from "./booking-types";
import { CancelNotice } from "./cancel-notice";
import { ConfirmationStep } from "./confirmation-step";
import { ScheduleStep } from "./schedule-step";
import { CHOOSE_METHOD_MESSAGE } from "./handoff-validation";
import { ContactStep } from "./contact-step";
import { ReviewStep } from "./review-step";
import { SiteDataProvider } from "./site-data-context";
import type { SubmitOrderResponse } from "./submit-booking";

const CANCEL = "Need to cancel your booking or close your account?";

function review(cancelEmail: string | null) {
  return renderToStaticMarkup(
    <SiteDataProvider catalog={DEFAULT_CATALOG} settings={DEFAULT_SITE_SETTINGS}>
    <ReviewStep
      isBundle={false}
      bundlePairServices=""
      name="Single Pair"
      price="$40"
      priceNote={undefined}
      Icon={Sparkles}
      pairs={[EMPTY_PAIR]}
      scheduleMethod="PICKUP"
      pickupAddress={EMPTY_ADDRESS}
      accessNotes=""
      pickupSelection={null}
      mailInDate={null}
      handoff={null}
      contact={EMPTY_CONTACT}
      onEdit={() => {}}
      onEditPair={() => {}}
      onConfirm={async () => {}}
      cancelEmail={cancelEmail}
    />
    </SiteDataProvider>,
  );
}

describe("CancelNotice", () => {
  it("links the shop inbox from the server", () => {
    const html = renderToStaticMarkup(<CancelNotice email="shop@example.com" />);
    expect(html).toContain(`${CANCEL} Email us at <a href="mailto:shop@example.com">shop@example.com</a>.`);
  });

  it("falls back to the contact form when no inbox is configured", () => {
    const html = renderToStaticMarkup(<CancelNotice email={null} />);
    expect(html).toContain(CANCEL);
    expect(html).toContain('href="/contact"');
    expect(html).not.toContain("mailto:");
  });
});

describe("ReviewStep agreements", () => {
  const html = review("shop@example.com");

  it("shows every risk acknowledgment plus the Terms Agreement, none pre-checked", () => {
    const checkboxes = html.match(/<input[^>]*type="checkbox"[^>]*>/g) ?? [];
    expect(checkboxes).toHaveLength(BOOKING_ACKNOWLEDGMENTS.length + 1);
    expect(checkboxes.every((box) => !box.includes("checked"))).toBe(true);
    expect(checkboxes.every((box) => box.includes("required"))).toBe(true);
  });

  it("gives every checkbox an accessible name by wrapping it in a label", () => {
    const labels = html.match(/<label class="booking-page-policy">.*?<\/label>/g) ?? [];
    expect(labels).toHaveLength(BOOKING_ACKNOWLEDGMENTS.length + 1);
    for (const label of labels) expect(label).toMatch(/<input[^>]*type="checkbox"[^>]*>.*<\/span>/);
    for (const ack of BOOKING_ACKNOWLEDGMENTS) expect(html).toContain(ack.lead);
  });

  it("keeps Confirm Booking disabled until everything is ticked", () => {
    const button = html.match(/<button[^>]*>Confirm Booking/)?.[0] ?? "";
    expect(button).toContain("disabled");
    expect(html).toContain("Tick each acknowledgment and the Terms Agreement");
  });

  it("opens the Terms Agreement PDF in a new tab", () => {
    expect(html).toContain(`href="${TERMS_AGREEMENT.href}" target="_blank" rel="noopener noreferrer"`);
    expect(TERMS_AGREEMENT.href).toMatch(/\.pdf$/);
    expect(html).toContain(`href="${PRIVACY_POLICY.href}"`);
  });

  it("tells the customer how to cancel, below the agreement checkboxes and above Confirm Booking", () => {
    expect(html).toContain(`${CANCEL} Email us at <a href="mailto:shop@example.com">`);
    expect(html.indexOf(CANCEL)).toBeGreaterThan(html.indexOf("Terms Agreement"));
    expect(html.indexOf(CANCEL)).toBeLessThan(html.indexOf("Confirm Booking"));
  });
});

describe("ConfirmationStep", () => {
  const result: SubmitOrderResponse = {
    order: {
      id: "ord_1",
      reference: "ATU-1001",
      fulfillmentMethod: "PICKUP",
      estimateCents: 8500,
      handoffFeeCents: 0,
      estimateIsMinimum: false,
      depositCents: 4250,
      pairCount: 1,
      bundleName: null,
    },
    paymentInstructions: { zelle: { recipient: "pay@example.com", name: "Shop" } },
  };

  it("tells the customer how to cancel", () => {
    const html = renderToStaticMarkup(<ConfirmationStep result={result} email="j@example.com" cancelEmail="shop@example.com" />);
    expect(html).toContain(`${CANCEL} Email us at <a href="mailto:shop@example.com">shop@example.com</a>.`);
  });

  it("points at the contact form when there is no inbox", () => {
    const html = renderToStaticMarkup(<ConfirmationStep result={result} email="j@example.com" cancelEmail={null} />);
    expect(html).toContain('href="/contact"');
  });
});

describe("ContactStep birth month and year", () => {
  const html = renderToStaticMarkup(
    <ContactStep contact={EMPTY_CONTACT} onChangeContact={() => {}} rush={false} onChangeRush={() => {}} onContinue={() => {}} />,
  );

  it("asks for both as required selects, month by name and years back 100", () => {
    expect(html).toContain("Birth month");
    expect(html).toContain("Birth year");
    expect(html).toContain(">January</option>");
    expect(html).toContain(">December</option>");
    const years = [...html.matchAll(/<option value="(\d{4})">/g)].map((m) => Number(m[1]));
    expect(years).toHaveLength(101);
    expect(years[0]! - years.at(-1)!).toBe(100);
    expect(html.match(/<select[^>]*required/g)).toHaveLength(2);
  });
});

describe("ScheduleStep (Step 3)", () => {
  function step(props: Partial<Parameters<typeof ScheduleStep>[0]> = {}, settings = DEFAULT_SITE_SETTINGS) {
    return renderToStaticMarkup(
      <SiteDataProvider catalog={DEFAULT_CATALOG} settings={settings}>
        <ScheduleStep
          method={null}
          onSelectMethod={() => {}}
          pickupAddress={EMPTY_ADDRESS}
          onChangePickupAddress={() => {}}
          accessNotes=""
          onChangeAccessNotes={() => {}}
          phone=""
          onChangePhone={() => {}}
          pickupSelection={null}
          onConfirmPickup={() => {}}
          mailInDate={null}
          onChangeMailInDate={() => {}}
          orderSubtotalCents={3000}
          onContinue={() => {}}
          {...props}
        />
      </SiteDataProvider>,
    );
  }

  it("asks the question and shows three radio cards with their price lines, none selected", () => {
    const html = step();
    expect(html).toContain("How should we get your pair?");
    expect(html).toContain('role="radiogroup"');
    const radios = html.match(/<input[^>]*type="radio"[^>]*>/g) ?? [];
    expect(radios).toHaveLength(3);
    expect(radios.some((r) => r.includes("checked"))).toBe(false);
    for (const text of ["Local Meetup", "Pickup &amp; Return", "Mail-In", "Free", "from $10 · Free in NYC on $100+", "$15 return · Free on $100+"]) {
      expect(html).toContain(text);
    }
    // Nothing chosen, so no panel: no address or phone fields.
    expect(html).not.toContain("handoff-street");
    expect(html).not.toContain("handoff-phone");
  });

  it("keeps the warning region in the page for the empty-choice message", () => {
    expect(step()).toMatch(/<p[^>]*id="schedule-step-warning"[^>]*role="status"/);
    expect(CHOOSE_METHOD_MESSAGE).toBe("Choose how you'd like to hand off your pair.");
  });

  it("offers only the methods Settings has on", () => {
    const html = step({}, { ...DEFAULT_SITE_SETTINGS, allowLocalMeetup: false, allowMailIn: false });
    expect(html.match(/type="radio"/g)).toHaveLength(1);
    expect(html).toContain("Pickup &amp; Return");
    expect(html).not.toContain("Local Meetup");
  });

  it("opens only the Meetup panel: spot, map link in a new tab, date and phone", () => {
    const html = step({ method: "MEETUP" });
    expect(html).toContain("90-15 Queens Blvd, Elmhurst, NY 11373");
    expect(html).toMatch(/<a href="https:\/\/www\.google\.com\/maps[^"]*" target="_blank" rel="noopener noreferrer"/);
    expect(html).toContain("handoff-phone");
    expect(html).not.toContain("handoff-street");
    expect(html).toContain("No fee for a Local Meetup.");
  });

  it("opens the Pickup & Return panel with a NY/NJ/CT state select and the live fee note for a Queens ZIP", () => {
    const html = step({ method: "PICKUP", pickupAddress: { ...EMPTY_ADDRESS, state: "NY", zip: "11101" } });
    for (const id of ["street", "city", "state", "zip", "when", "phone", "notes"]) expect(html).toContain(`id="handoff-${id}"`);
    const options = [...html.matchAll(/<option[^>]*>([A-Z]{2})<\/option>/g)].map((m) => m[1]);
    expect(options).toEqual(["NY", "NJ", "CT"]);
    expect(html).toMatch(/maxLength="500"/i);
    expect(html).toContain("Queens / Brooklyn: $10 pickup &amp; return. Add $70 more to your order for free pickup.");
  });

  it("says the fee is free once the order is $100+, and when the state isn't served", () => {
    const free = step({ method: "PICKUP", pickupAddress: { ...EMPTY_ADDRESS, state: "NY", zip: "11101" }, orderSubtotalCents: 10000 });
    expect(free).toContain("Free pickup &amp; return in Queens / Brooklyn on orders of $100+.");
    const outside = step({ method: "PICKUP", pickupAddress: { ...EMPTY_ADDRESS, state: "TX", zip: "75001" } });
    expect(outside).toContain("Pickup &amp; Return covers NY, NJ and CT. Choose Mail-In for other states.");
  });

  it("opens the Mail-In panel with every US state and the return-shipping note", () => {
    const html = step({ method: "MAIL_IN" });
    expect(html).toContain("handoff-street");
    expect(html).not.toContain("handoff-phone");
    expect(html).toContain(">TX</option>");
    expect(html).toContain("Return shipping: $15.");
  });
});
