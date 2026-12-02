import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { OrderDetail } from "./order-detail";
import { Money } from "@/shared/money/money";

// AdminDialog (used by OrderDetailDialog) reads the router to close on Escape/backdrop; not exercised here.
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));

const { OrderDetailDialog } = await import("./order-detail-dialog");

function detail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    orderId: "ord_1",
    reference: "ATU-1001",
    bookedAt: new Date("2026-10-01T12:00:00Z"),
    status: "REQUEST_SUBMITTED",
    customer: { name: "Jordan Smith", email: "jordan@example.com", phone: "(212) 555-0142", born: "Mar 1990", fulfillment: "Pickup & Return", schedule: null, address: [], zone: null, accessNotes: null, meetupSpot: null },
    bundleName: null,
    bundlePrice: null,
    pairs: [],
    timeline: [],
    payment: {
      deposit: null,
      balance: null,
      balanceOwed: null,
      estimate: Money.fromCents(8500),
      handoffFee: { label: "Pickup & Return fee", amount: Money.fromCents(1000), free: false },
      estimateIsMinimum: false,
      depositDue: Money.fromCents(4250),
      rush: null,
      quoted: null,
    },
    notes: [],
    returnVisit: { kind: "none" },
    edit: { updatedAt: new Date().toISOString(), contactName: "", contactEmail: "", contactPhone: "", meetupSpot: null, line1: "", line2: "", city: "", state: "", zip: "", pairs: [] },
    ...overrides,
  };
}

function pair(overrides: Partial<OrderDetail["pairs"][number]> = {}): OrderDetail["pairs"][number] {
  return {
    itemId: "item_1",
    photo: { kind: "none" } as OrderDetail["pairs"][number]["photo"],
    title: "Nike Air Max 90",
    details: [],
    estimate: Money.fromCents(3000),
    price: null,
    status: "APPROVED",
    displayStatus: "APPROVED",
    requiresQuote: true,
    services: [],
    suedeFee: null,
    nextStatuses: [],
    held: null,
    autoApproved: false,
    ...overrides,
  };
}

describe("OrderDetailDialog", () => {
  it("shows when the customer was born (month and year) in the customer section", () => {
    const render = (born: string | null) =>
      renderToStaticMarkup(
        <OrderDetailDialog
          detail={detail({ customer: { ...detail().customer, born } })}
          closeHref="/admin"
          viewHref="/admin?order=ord_1"
          editHref="/admin?order=ord_1&edit=order"
          fullPageHref="/admin/orders/ord_1"
        />,
      );
    expect(render("Mar 1990")).toContain("<dt>Born</dt><dd>Mar 1990</dd>");
    expect(render(null)).not.toContain("<dt>Born</dt>");
  });

  it("shows a 'Set price — no quote needed' note for an auto-approved pair (ADR-0017)", () => {
    const html = renderToStaticMarkup(
      <OrderDetailDialog
        detail={detail({ pairs: [pair({ autoApproved: true })] })}
        closeHref="/admin"
        viewHref="/admin?order=ord_1"
        editHref="/admin?order=ord_1&edit=order"
        fullPageHref="/admin/orders/ord_1"
      />,
    );
    expect(html).toContain("Set price — no quote needed");
  });

  it("doesn't show the auto-approved note for a pair that went through a Quote", () => {
    const html = renderToStaticMarkup(
      <OrderDetailDialog
        detail={detail({ pairs: [pair({ autoApproved: false })] })}
        closeHref="/admin"
        viewHref="/admin?order=ord_1"
        editHref="/admin?order=ord_1&edit=order"
        fullPageHref="/admin/orders/ord_1"
      />,
    );
    expect(html).not.toContain("Set price — no quote needed");
  });

  it("shows 'View full order' and 'Edit Order' in the read-only view", () => {
    const html = renderToStaticMarkup(
      <OrderDetailDialog detail={detail()} closeHref="/admin" viewHref="/admin?order=ord_1" editHref="/admin?order=ord_1&edit=order" fullPageHref="/admin/orders/ord_1" />,
    );
    expect(html).toContain("View full order");
    expect(html).toContain("Edit Order");
  });

  it("hides 'View full order' (and Edit Order) while editing, so unsaved edits can't be discarded by a stray click", () => {
    const html = renderToStaticMarkup(
      <OrderDetailDialog detail={detail()} closeHref="/admin" viewHref="/admin?order=ord_1" editHref="/admin?order=ord_1&edit=order" fullPageHref="/admin/orders/ord_1" editing />,
    );
    expect(html).not.toContain("View full order");
    expect(html).not.toContain(">Edit Order<");
  });
});

describe("OrderDetailDialog: handoff", () => {
  const render = (d: OrderDetail) =>
    renderToStaticMarkup(
      <OrderDetailDialog detail={d} closeHref="/admin" viewHref="/admin?order=ord_1" editHref="/admin?order=ord_1&edit=order" fullPageHref="/admin/orders/ord_1" />,
    );

  it("shows the fee as its own line, FREE when waived, with zone and access notes", () => {
    const base = detail();
    const paid = render({ ...base, customer: { ...base.customer, zone: "Queens / Brooklyn", accessNotes: "Gate code 1234" } });
    expect(paid).toContain("Pickup &amp; Return fee");
    expect(paid).toContain("$10");
    expect(paid).toContain("Queens / Brooklyn");
    expect(paid).toContain("Gate code 1234");
    const free = render({ ...base, payment: { ...base.payment, handoffFee: { label: "Return shipping", amount: Money.zero(), free: true } } });
    expect(free).toContain("<dt>Return shipping</dt><dd>FREE</dd>");
  });

  it("shows the meetup spot instead of an address for a Local Meetup", () => {
    const base = detail();
    const html = render({ ...base, customer: { ...base.customer, fulfillment: "Local Meetup", meetupSpot: "90-15 Queens Blvd, Elmhurst, NY 11373" }, payment: { ...base.payment, handoffFee: { label: "Local Meetup fee", amount: Money.zero(), free: false } } });
    expect(html).toContain("<dt>Meetup spot</dt>");
    expect(html).toContain("90-15 Queens Blvd, Elmhurst, NY 11373");
    expect(html).not.toContain("<dt>Address</dt>");
    expect(html).toContain("<dt>Local Meetup fee</dt><dd>$0</dd>");
  });
});

describe("Edit Order for a Local Meetup", () => {
  it("hides the address fields and shows the meetup spot read-only", () => {
    const base = detail();
    const html = renderToStaticMarkup(
      <OrderDetailDialog
        detail={{ ...base, edit: { ...base.edit, meetupSpot: "90-15 Queens Blvd, Elmhurst, NY 11373" } }}
        closeHref="/admin"
        viewHref="/admin?order=ord_1"
        editHref="/admin?order=ord_1&edit=order"
        fullPageHref="/admin/orders/ord_1"
        editing
      />,
    );
    expect(html).toContain("Meetup spot: 90-15 Queens Blvd, Elmhurst, NY 11373");
    expect(html).toContain('name="contactName"');
    expect(html).not.toContain('name="line1"');
    expect(html).not.toContain('name="zip"');
  });

  it("keeps the address fields for any other method", () => {
    const html = renderToStaticMarkup(
      <OrderDetailDialog detail={detail()} closeHref="/admin" viewHref="/admin?order=ord_1" editHref="/admin?order=ord_1&edit=order" fullPageHref="/admin/orders/ord_1" editing />,
    );
    expect(html).toContain('name="line1"');
  });
});
