import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "@/features/orders/default-catalog";
import { UnauthorizedError, type ActingUser } from "@/features/accounts/authz";
import { ITEM_STATUSES } from "@/features/orders/domain";
import { InMemoryOrderRepository } from "@/features/orders/repositories/in-memory-order-repository";
import type { NewItemInput, NewOrderInput, StatusChange } from "@/features/orders/repositories/order-repository";
import { Money } from "@/shared/money/money";
import { buildTimeline, getOrderDetail } from "./order-detail";

const ADMIN: ActingUser = { accountId: "acc_admin", role: "ADMIN" };

let counter = 0;
function item(overrides: Partial<NewItemInput> = {}): NewItemInput {
  counter += 1;
  return {
    brand: "Nike",
    model: "Air Max 90",
    description: "Yellowed midsole",
    material: "Leather",
    serviceIds: ["reglue", "laces"],
    estimate: Money.fromCents(6500),
    requiresQuote: true,
    photos: [{ key: `photos/${counter}.jpg`, uploadKey: `bookings/${counter}.jpg` }],
    ...overrides,
  };
}

function newOrder(overrides: Partial<NewOrderInput> = {}): NewOrderInput {
  counter += 1;
  return {
    owner: {
      newCustomer: { email: `c${counter}@example.com`, phone: "2125550142" },
    },
    contactName: "Jordan Smith",
    contactEmail: "jordan@example.com",
    contactPhone: "(212) 555-0142",
    birthMonth: 3,
    birthYear: 1990,
    policyAcceptedAt: new Date(),
    terms: {
      version: "v1",
      url: "/terms.pdf",
      sha256: "x",
      acknowledgments: {},
    },
    fulfillment: {
      method: "PICKUP",
      address: {
        line1: "12 Elm St",
        line2: "Apt 4",
        city: "Brooklyn",
        state: "NY",
        zip: "11201",
      },
      date: "2026-10-03",
      slot: "4:30 PM – 5:00 PM",
      accessNotes: "Gate code 1234",
    },
    rush: true,
    estimate: Money.fromCents(8500),
    estimateIsMinimum: false,
    deposit: Money.fromCents(4250),
    depositPayment: { method: "ZELLE", amount: Money.fromCents(4250) },
    collection: null,
    submissionKey: null,
    submissionFingerprint: null,
    bundleId: null,
    alertBody: "Jordan · Standard Clean · Mail-In",
    items: [item()],
    ...overrides,
  };
}

function setup() {
  const orders = new InMemoryOrderRepository();
  return {
    orders,
    photoUrl: async (key: string) => `https://photos.test/${key}`,
    catalog: { load: async () => DEFAULT_CATALOG },
  };
}

describe("getOrderDetail", () => {
  it("rejects a non-admin caller", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    await expect(getOrderDetail(deps, { accountId: "acc_1", role: "CUSTOMER" }, order.id)).rejects.toThrow(UnauthorizedError);
  });

  it("is null for an unknown id", async () => {
    expect(await getOrderDetail(setup(), ADMIN, "nope")).toBeNull();
  });

  it("gathers the customer, pair, payment and totals", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(
      newOrder({
        handoffFee: Money.fromCents(1000),
        handoffZone: "QUEENS_BROOKLYN",
        fulfillment: { method: "PICKUP", address: { line1: "12 Elm St", line2: "Apt 4", city: "Brooklyn", state: "NY", zip: "11201" }, date: "2026-10-03", slot: "4:30 PM – 5:00 PM", accessNotes: "Gate code 1234" },
      }),
    );

    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;

    expect(detail).toMatchObject({
      orderId: order.id,
      reference: `ATU-${order.number}`,
      status: "REQUEST_SUBMITTED",
      bundleName: null,
      customer: {
        name: "Jordan Smith",
        email: "jordan@example.com",
        phone: "(212) 555-0142",
        born: "Mar 1990",
        fulfillment: "Pickup & Return",
        schedule: { date: "2026-10-03", slot: "4:30 PM – 5:00 PM" },
        address: ["12 Elm St", "Apt 4", "Brooklyn, NY 11201"],
        zone: "Queens / Brooklyn",
        accessNotes: "Gate code 1234",
        meetupSpot: null,
      },
      payment: {
        deposit: { method: "ZELLE", status: "PENDING" },
        estimateIsMinimum: false,
      },
    });
    expect(detail.payment.handoffFee).toEqual({ label: "Pickup & Return fee", amount: Money.fromCents(1000), free: false });
    expect(detail.payment.estimate.format()).toBe("$85");
    expect(detail.payment.depositDue.format()).toBe("$42.50");
    expect(detail.payment.rush?.format()).toBe("$20");
    expect(detail.pairs).toEqual([
      expect.objectContaining({
        title: "Nike Air Max 90",
        details: ["Leather", "Yellowed midsole"],
        photo: { kind: "stored", url: expect.stringMatching(/^https:\/\/photos\.test\/photos\//) },
        services: [
          { name: "Reglue", price: "$50+", isMinimum: true },
          { name: "Lace Replacement", price: "$15", isMinimum: false },
        ],
        suedeFee: null,
        nextStatuses: expect.arrayContaining(["UNDER_REVIEW", "CANCELLED"]),
      }),
    ]);
  });

  it("shows a Local Meetup's date and slot and no address", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder({ fulfillment: { method: "MEETUP", date: "2026-10-03", slot: "4:30 PM – 5:00 PM" }, collection: null }));
    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.customer).toMatchObject({ fulfillment: "Local Meetup", schedule: { date: "2026-10-03", slot: "4:30 PM – 5:00 PM" }, address: [] });
    expect(detail.edit).toMatchObject({ line1: "", city: "", state: "", zip: "", meetupSpot: "90-15 Queens Blvd, Elmhurst, NY 11373" });
    expect(detail.customer).toMatchObject({ zone: null, accessNotes: null, meetupSpot: "90-15 Queens Blvd, Elmhurst, NY 11373" });
    expect(detail.payment.handoffFee).toEqual({ label: "Local Meetup fee", amount: Money.zero(), free: false });
  });

  it("shows the quote per pair and a quoted total once any pair is quoted", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder({ rush: false, bundleId: "fresh-three", items: [item(), item(), item()] }));
    expect((await getOrderDetail(deps, ADMIN, order.id))!.payment.quoted).toBeNull();

    deps.orders.orders.get(order.id)!.items[0]!.price = Money.fromCents(7000);
    let detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.pairs.map((pair) => pair.price?.cents ?? null)).toEqual([7000, null, null]);
    expect(detail.payment.quoted).toMatchObject({ complete: false, pairs: 1, of: 3 });
    expect(detail.payment.quoted!.total.cents).toBe(7000);

    for (const pair of deps.orders.orders.get(order.id)!.items) pair.price = Money.fromCents(7000);
    deps.orders.orders.get(order.id)!.items[2]!.status = "CANCELLED";
    detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.payment.quoted).toMatchObject({ complete: true, pairs: 2, of: 2 });
    expect(detail.payment.quoted!.total.cents).toBe(14000);
  });

  it("offers every other status, including Quote Sent, Approved and Completed, and none from a finished pair", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    for (const status of ["UNDER_REVIEW", "QUOTE_SENT"] as const) {
      deps.orders.orders.get(order.id)!.items[0]!.status = status;
      const { nextStatuses } = (await getOrderDetail(deps, ADMIN, order.id))!.pairs[0]!;
      expect(nextStatuses).toHaveLength(ITEM_STATUSES.length - 1);
      expect(nextStatuses).toEqual(expect.arrayContaining(["REQUEST_SUBMITTED", "APPROVED", "COMPLETED", "CANCELLED"]));
    }
  });

  it("names Mail-In and leaves a Bundle's Service prices off", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(
      newOrder({
        bundleId: "fresh-three",
        fulfillment: {
          method: "MAIL_IN",
          address: {
            line1: "1 Main St",
            line2: null,
            city: "Austin",
            state: "TX",
            zip: "73301",
          },
          preferredDate: null,
        },
        items: [item(), item(), item()],
      }),
    );

    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;

    expect(detail.customer).toMatchObject({
      fulfillment: "Mail-In",
      zone: null,
      schedule: null,
      address: ["1 Main St", "Austin, TX 73301"],
    });
    expect(detail.payment.handoffFee).toEqual({ label: "Return shipping", amount: Money.zero(), free: true });
    expect(detail.bundleName).toBe("The Fresh Three");
    expect(detail.pairs.flatMap((pair) => pair.services.map((service) => service.price))).toEqual([null, "$15", null, "$15", null, "$15"]);
  });

  it("breaks out the Suede fee, a minimum price and a quote beside the catalog estimate", async () => {
    const deps = setup();
    const suede = await deps.orders.create(newOrder({ items: [item({ material: "Suede", serviceIds: ["standard"], estimate: Money.fromCents(4000) })] }));
    let pair = (await getOrderDetail(deps, ADMIN, suede.order.id))!.pairs[0]!;
    expect(pair.suedeFee?.format()).toBe("$10");
    expect(pair.services).toEqual([{ name: "Standard Clean", price: "$30", isMinimum: false }]);

    const minimum = await deps.orders.create(newOrder({ items: [item({ serviceIds: ["reglue"], estimate: Money.fromCents(5000) })] }));
    deps.orders.orders.get(minimum.order.id)!.items[0]!.price = Money.fromCents(6500);
    pair = (await getOrderDetail(deps, ADMIN, minimum.order.id))!.pairs[0]!;
    expect(pair.services).toEqual([{ name: "Reglue", price: "$50+", isMinimum: true }]);
    expect(pair.suedeFee).toBeNull();
    expect(pair.price?.format()).toBe("$65");
    expect(pair.estimate.format()).toBe("$50");
  });

  it("shows one Bundle price and no per-pair prices or Suede fee", async () => {
    const deps = setup();
    const est = { estimate: Money.fromCents(5000), serviceIds: ["premium"] };
    const { order } = await deps.orders.create(newOrder({ bundleId: "fresh-three", items: [item({ material: "Suede", ...est }), item(est), item(est)] }));
    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.bundlePrice?.format()).toBe("$150");
    expect(detail.pairs.map((pair) => pair.suedeFee)).toEqual([null, null, null]);
    expect(detail.pairs.flatMap((pair) => pair.services.map((service) => service.isMinimum))).not.toContain(true);
  });

  it("prices a Bundle pair's Add-ons but not its Bundle Service", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder({ bundleId: "fresh-three", items: [item({ serviceIds: ["premium", "laces"] }), item(), item()] }));
    const pair = (await getOrderDetail(deps, ADMIN, order.id))!.pairs[0]!;
    expect(pair.services).toEqual([
      { name: "Premium Clean", price: null, isMinimum: false },
      { name: "Lace Replacement", price: "$15", isMinimum: false },
    ]);
  });

  it("takes the Bundle price from the stored estimates: a cancelled pair lowers it, the catalog price doesn't matter", async () => {
    const deps = setup();
    const est = { estimate: Money.fromCents(5000), serviceIds: ["premium"] };
    const { order } = await deps.orders.create(newOrder({ bundleId: "fresh-three", items: [item(est), item(est), item(est)] }));
    const stored = deps.orders.orders.get(order.id)!;
    stored.items[0]!.status = "CANCELLED";
    expect((await getOrderDetail(deps, ADMIN, order.id))!.bundlePrice?.format()).toBe("$100");
    const other = await deps.orders.create(newOrder({ bundleId: "fresh-three", items: [item({ estimate: Money.fromCents(4000), serviceIds: ["premium"] }), item({ estimate: Money.fromCents(4000), serviceIds: ["premium"] }), item({ estimate: Money.fromCents(4000), serviceIds: ["premium"] })] }));
    expect((await getOrderDetail(deps, ADMIN, other.order.id))!.bundlePrice?.format()).toBe("$120");
  });

  it("fall-boots Suede pair with Standard Clean and laces: Add-on priced, no Suede fee, Bundle price $120", async () => {
    const deps = setup();
    const pairs = [4000, 4000, 4000].map((cents, i) =>
      item({ material: "Suede", serviceIds: i === 0 ? ["standard", "laces"] : ["standard"], estimate: Money.fromCents(i === 0 ? cents + 1500 : cents) }),
    );
    const { order } = await deps.orders.create(newOrder({ bundleId: "fall-boots", items: pairs }));
    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.pairs[0]!.services).toEqual([
      { name: "Standard Clean", price: null, isMinimum: false },
      { name: "Lace Replacement", price: "$15", isMinimum: false },
    ]);
    expect(detail.pairs[0]!.suedeFee).toBeNull();
    expect(detail.bundlePrice?.format()).toBe("$120");
  });

  it("has no Bundle price for a plain Order", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    expect((await getOrderDetail(deps, ADMIN, order.id))!.bundlePrice).toBeNull();
  });

  it("shows the Order's notes, oldest first", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    deps.orders.notes.push(
      {
        id: "n2",
        orderId: order.id,
        body: "Second",
        createdAt: new Date("2026-10-02T12:00:00Z"),
      },
      {
        id: "n1",
        orderId: order.id,
        body: "First",
        createdAt: new Date("2026-10-01T12:00:00Z"),
      },
      {
        id: "n3",
        orderId: "other",
        body: "Elsewhere",
        createdAt: new Date("2026-10-01T12:00:00Z"),
      },
    );

    expect((await getOrderDetail(deps, ADMIN, order.id))!.notes.map((note) => note.body)).toEqual(["First", "Second"]);
  });

  it("carries what Edit Order starts from: stored values, blanks as empty text, and the Order's stamp", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    const { edit } = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(edit).toMatchObject({ updatedAt: order.updatedAt.toISOString(), contactName: order.contactName, line1: "12 Elm St", line2: "Apt 4", state: "NY", zip: "11201" });
    expect(edit.pairs).toEqual([expect.objectContaining({ itemId: order.items[0]!.id, label: "Pair", size: "", condition: "" })]);
  });

  it("doesn't read a confirmed deposit as a status change", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    await deps.orders.confirmPayment({ paymentId: order.payments[0]!.id, method: "ZELLE", actorAccountId: "acc_admin", idempotencyKey: "k1" });

    expect(await deps.orders.listStatusChanges(order.id)).toEqual([]);
  });

  it("times the timeline from the audit log", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    await deps.orders.transitionItemStatus({
      itemId: order.items[0]!.id,
      toStatus: "UNDER_REVIEW",
      entry: {
        action: "STATUS_TRANSITION",
        fromStatus: "REQUEST_SUBMITTED",
        toStatus: "UNDER_REVIEW",
        actorAccountId: "acc_admin",
        idempotencyKey: null,
      },
    });

    const { timeline } = (await getOrderDetail(deps, ADMIN, order.id))!;

    expect(timeline.map((step) => [step.status, step.state])).toEqual([
      ["REQUEST_SUBMITTED", "done"],
      ["UNDER_REVIEW", "current"],
      ["QUOTE_SENT", "upcoming"],
      ["APPROVED", "upcoming"],
      ["AWAITING_SNEAKERS", "upcoming"],
      ["IN_PROGRESS", "upcoming"],
      ["QUALITY_CHECK", "upcoming"],
      ["READY_FOR_PICKUP_SHIPPING", "upcoming"],
      ["COMPLETED", "upcoming"],
    ]);
    expect(timeline[0]!.at).toEqual(order.createdAt);
    expect(timeline[1]!.at).toBeInstanceOf(Date);
    expect(timeline[2]!.at).toBeNull();
  });

  it("offers no next status for a finished pair", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder());
    order.items[0]!.status = "COMPLETED";
    expect((await getOrderDetail(deps, ADMIN, order.id))!.pairs[0]!.nextStatuses).toEqual([]);
  });

  it("flags a Cleaning/Add-on-only pair created already Approved as autoApproved (ADR-0017)", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder({ items: [item({ serviceIds: ["standard"], requiresQuote: false })] }));
    expect((await getOrderDetail(deps, ADMIN, order.id))!.pairs[0]!.autoApproved).toBe(true);
  });

  it("shows a Cleaning-only Order as Request Submitted on the quote-free timeline, whether stored Approved or Quote Sent", async () => {
    for (const stored of ["APPROVED", "QUOTE_SENT"] as const) {
      const deps = setup();
      const { order } = await deps.orders.create(newOrder({ items: [item({ serviceIds: ["standard"], requiresQuote: false })] }));
      order.items[0]!.status = stored;
      const detail = (await getOrderDetail(deps, ADMIN, order.id))!;
      expect(detail.status).toBe("REQUEST_SUBMITTED");
      expect(detail.pairs[0]).toMatchObject({ status: stored, displayStatus: "REQUEST_SUBMITTED", requiresQuote: false });
      expect(detail.pairs[0]!.nextStatuses).not.toContain("UNDER_REVIEW");
      expect(detail.pairs[0]!.nextStatuses).not.toContain("APPROVED");
      expect(detail.pairs[0]!.nextStatuses).not.toContain("QUOTE_SENT");
      expect(detail.timeline.map((step) => [step.status, step.state])).toEqual([
        ["REQUEST_SUBMITTED", "current"],
        ["AWAITING_SNEAKERS", "upcoming"],
        ["IN_PROGRESS", "upcoming"],
        ["QUALITY_CHECK", "upcoming"],
        ["READY_FOR_PICKUP_SHIPPING", "upcoming"],
        ["COMPLETED", "upcoming"],
      ]);
      expect(detail.timeline[0]!.at).toEqual(order.createdAt);
    }
  });

  it("keeps the full pipeline and each pair's own behaviour on a mixed Order", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(
      newOrder({ items: [item({ serviceIds: ["standard"], requiresQuote: false }), item({ serviceIds: ["oxidation"] })] }),
    );
    order.items[0]!.status = "APPROVED";
    order.items[1]!.status = "UNDER_REVIEW";
    const detail = (await getOrderDetail(deps, ADMIN, order.id))!;
    expect(detail.status).toBe("UNDER_REVIEW");
    expect(detail.timeline).toHaveLength(9);
    expect(detail.pairs.map((pair) => [pair.displayStatus, pair.requiresQuote])).toEqual([
      ["REQUEST_SUBMITTED", false],
      ["UNDER_REVIEW", true],
    ]);
  });

  it("never flags a Restoration pair as autoApproved, even moved straight to Approved with no Quote Sent (ADR-0017)", async () => {
    const deps = setup();
    const { order } = await deps.orders.create(newOrder({ items: [item({ serviceIds: ["oxidation"] })] }));
    // A plain admin Update Status move (adminStatusMoves) can skip straight to Approved
    // without ever recording a QUOTE_SENT status change — this pair still needs its quote.
    order.items[0]!.status = "APPROVED";
    expect((await getOrderDetail(deps, ADMIN, order.id))!.pairs[0]!.autoApproved).toBe(false);
  });
});

describe("buildTimeline", () => {
  const at = (iso: string) => new Date(iso);
  const booked = at("2026-10-01T10:00:00Z");
  const changes: StatusChange[] = [
    { itemId: "a", toStatus: "UNDER_REVIEW", at: at("2026-10-01T11:00:00Z") },
    { itemId: "b", toStatus: "UNDER_REVIEW", at: at("2026-10-01T12:00:00Z") },
    { itemId: "a", toStatus: "QUOTE_SENT", at: at("2026-10-01T13:00:00Z") },
  ];

  it("times a step when its last pair reached it, and leaves it untimed until they all have", () => {
    const timeline = buildTimeline("UNDER_REVIEW", [{ id: "a" }, { id: "b" }], changes, booked);
    expect(timeline.find((step) => step.status === "UNDER_REVIEW")).toMatchObject({ state: "current", at: at("2026-10-01T12:00:00Z") });
    expect(timeline.find((step) => step.status === "QUOTE_SENT")!.at).toBeNull();
  });

  it("times a step a pair reached again after stepping back by the latest time", () => {
    const again: StatusChange[] = [
      { itemId: "a", toStatus: "UNDER_REVIEW", at: at("2026-10-01T11:00:00Z") },
      { itemId: "a", toStatus: "REQUEST_SUBMITTED", at: at("2026-10-01T12:00:00Z") },
      { itemId: "a", toStatus: "UNDER_REVIEW", at: at("2026-10-01T15:00:00Z") },
    ];
    const timeline = buildTimeline("UNDER_REVIEW", [{ id: "a" }], again, booked);
    expect(timeline.find((step) => step.status === "UNDER_REVIEW")!.at).toEqual(at("2026-10-01T15:00:00Z"));
  });

  it("doesn't invent a time when the log has none", () => {
    const timeline = buildTimeline("QUOTE_SENT", [{ id: "c" }], [], booked);
    expect(timeline.filter((step) => step.state === "done").map((step) => [step.status, step.at])).toEqual([
      ["REQUEST_SUBMITTED", booked],
      ["UNDER_REVIEW", null],
    ]);
  });

  it("uses the quote-free pipeline when no pair needs a Quote: a stored Approved or Quote Sent reads Request Submitted", () => {
    const timeline = buildTimeline("REQUEST_SUBMITTED", [{ id: "a" }], changes, booked, false);
    expect(timeline.map((step) => step.status)).toEqual(["REQUEST_SUBMITTED", "AWAITING_SNEAKERS", "IN_PROGRESS", "QUALITY_CHECK", "READY_FOR_PICKUP_SHIPPING", "COMPLETED"]);
    expect(timeline[0]).toMatchObject({ state: "current", at: booked });
    expect(timeline.slice(1).every((step) => step.state === "upcoming")).toBe(true);
  });

  it("marks every step done once Completed", () => {
    expect(buildTimeline("COMPLETED", [{ id: "a" }], [], booked).map((step) => step.state)).toEqual(Array(9).fill("done"));
  });

  it("stops at the steps a cancelled Order reached, then Cancelled", () => {
    const cancelled: StatusChange[] = [...changes.slice(0, 1), { itemId: "a", toStatus: "CANCELLED", at: at("2026-10-01T14:00:00Z") }];
    expect(buildTimeline("CANCELLED", [{ id: "a" }], cancelled, booked).map((step) => [step.status, step.state, step.at])).toEqual([
      ["REQUEST_SUBMITTED", "done", booked],
      ["UNDER_REVIEW", "done", at("2026-10-01T11:00:00Z")],
      ["CANCELLED", "current", at("2026-10-01T14:00:00Z")],
    ]);
  });
});
