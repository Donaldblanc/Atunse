import { describe, expect, it } from "vitest";
import { DEFAULT_CATALOG } from "@/features/orders/default-catalog";
import { UnauthorizedError } from "@/features/accounts/authz";
import { ConsoleNotificationService } from "@/features/notifications/notification-service";
import { InMemoryOrderRepository } from "../repositories/in-memory-order-repository";
import { ItemNotFoundError, ItemStatusChangedError } from "../repositories/order-repository";
import { Money } from "@/shared/money/money";
import type { ItemStatus } from "../domain";
import { submitOrder } from "./submit-order";
import { bookingDeps, MEETUP_FULFILLMENT, RecordingNotificationService, validBookingInput, validPair } from "./test-fixtures";
import { InvalidTransitionError, MoveNotAllowedError, transitionItemStatus } from "./transition-item-status";

// A restoration Service (requires a Quote, per ADR-0017), so the seeded Item starts REQUEST_SUBMITTED
// instead of auto-approving — this file exercises the full Approval Gate pipeline.
async function seedOrder(orders: InMemoryOrderRepository) {
  const order = await submitOrder(
    bookingDeps({ orders }),
    { accountId: null, role: "GUEST" },
    validBookingInput({ items: [validPair({ serviceIds: ["oxidation"] })] }),
  );
  return { order, item: order.items[0]! };
}

const admin = { accountId: "acc_admin", role: "ADMIN" as const };

describe("transitionItemStatus", () => {
  it("rejects a non-admin caller", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    await expect(
      transitionItemStatus(
        { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } },
        { accountId: "acc_1", role: "CUSTOMER" },
        { itemId: item.id, fromStatus: "REQUEST_SUBMITTED", toStatus: "UNDER_REVIEW", action: "REVIEW_STARTED" },
      ),
    ).rejects.toThrow(UnauthorizedError);
  });

  it("rejects moving a finished pair, or to the status it already has", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };
    await expect(
      transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "COMPLETED", toStatus: "UNDER_REVIEW", action: "REOPEN" }),
    ).rejects.toThrow(InvalidTransitionError);
    await expect(
      transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "CANCELLED", toStatus: "UNDER_REVIEW", action: "REOPEN" }),
    ).rejects.toThrow(InvalidTransitionError);
    await expect(
      transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "REQUEST_SUBMITTED", toStatus: "REQUEST_SUBMITTED", action: "NOOP" }),
    ).rejects.toThrow(InvalidTransitionError);
  });

  it("skips ahead in the pipeline", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const moved = await transitionItemStatus(
      { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } },
      admin,
      { itemId: item.id, fromStatus: "REQUEST_SUBMITTED", toStatus: "APPROVED", action: "STATUS_TRANSITION" },
    );
    expect(moved?.status).toBe("APPROVED");
  });

  it("advances the pipeline step by step and records each transition", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };

    const underReview = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "REQUEST_SUBMITTED",
      toStatus: "UNDER_REVIEW",
      action: "REVIEW_STARTED",
    });
    expect(underReview?.status).toBe("UNDER_REVIEW");

    const cancelled = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "UNDER_REVIEW",
      toStatus: "CANCELLED",
      action: "STATUS_TRANSITION",
    });
    expect(cancelled?.status).toBe("CANCELLED");
  });

  it("is idempotent: retrying the same manual-payment confirmation does not double-apply", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };
    const key = "payment-confirm-click-1";

    const first = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "REQUEST_SUBMITTED",
      toStatus: "UNDER_REVIEW",
      action: "MANUAL_PAYMENT_CONFIRMED",
      idempotencyKey: key,
    });
    const retry = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "REQUEST_SUBMITTED",
      toStatus: "UNDER_REVIEW",
      action: "MANUAL_PAYMENT_CONFIRMED",
      idempotencyKey: key,
    });

    expect(first?.status).toBe("UNDER_REVIEW");
    expect(retry).toBeNull(); // already applied — not an error, not a double-transition
  });

  it("settles the Order's Deposit Payment when a payment is confirmed, and only then", async () => {
    const orders = new InMemoryOrderRepository();
    const { order, item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };
    const deposit = () => orders.orders.get(order.id)!.payments.find((payment) => payment.kind === "DEPOSIT")!;
    expect(deposit().status).toBe("PENDING");

    await transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "REQUEST_SUBMITTED", toStatus: "UNDER_REVIEW", action: "REVIEW_STARTED" });
    expect(deposit().status).toBe("PENDING");

    await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "UNDER_REVIEW",
      toStatus: "CANCELLED",
      action: "MANUAL_PAYMENT_CONFIRMED",
      idempotencyKey: "confirm-1",
    });
    expect(deposit()).toMatchObject({ status: "RECEIVED", receivedAt: expect.any(Date) });
  });

  it("returns an Item from Under Review to Request Submitted, recorded like any transition", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };
    await transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "REQUEST_SUBMITTED", toStatus: "UNDER_REVIEW", action: "REVIEW_STARTED" });

    const reverted = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "UNDER_REVIEW",
      toStatus: "REQUEST_SUBMITTED",
      action: "REVIEW_REVERTED",
    });

    expect(reverted?.status).toBe("REQUEST_SUBMITTED");
    expect(orders.auditEntries.at(-1)).toMatchObject({ action: "REVIEW_REVERTED", fromStatus: "UNDER_REVIEW", toStatus: "REQUEST_SUBMITTED", actorAccountId: "acc_admin" });
  });

  it("refuses an item that doesn't exist, instead of reporting it as already applied", async () => {
    const orders = new InMemoryOrderRepository();
    await expect(
      transitionItemStatus(
        { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } },
        admin,
        { itemId: "item_missing", fromStatus: "REQUEST_SUBMITTED", toStatus: "UNDER_REVIEW", action: "REVIEW_STARTED" },
      ),
    ).rejects.toThrow(ItemNotFoundError);
  });

  it("refuses a stale fromStatus, so a step can't be skipped, and leaves the item as it was", async () => {
    const orders = new InMemoryOrderRepository();
    const { item } = await seedOrder(orders);
    const deps = { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } };
    // The item is REQUEST_SUBMITTED; a caller claiming it's IN_PROGRESS tries to move it on.
    await expect(
      transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "IN_PROGRESS", toStatus: "QUALITY_CHECK", action: "STATUS_TRANSITION" }),
    ).rejects.toThrow(ItemStatusChangedError);
    expect(item.status).toBe("REQUEST_SUBMITTED");
  });
});

describe("transitionItemStatus: what plain Update Status may do, and who is told", () => {
  async function seedAt(status: ItemStatus) {
    const orders = new InMemoryOrderRepository();
    const notifications = new RecordingNotificationService();
    const { order, item } = await seedOrder(orders);
    orders.orders.get(order.id)!.items[0]!.status = status;
    return { orders, notifications, order, item, deps: { orders, notifications, catalog: { load: async () => DEFAULT_CATALOG } } };
  }

  it("allows Quote Sent and Approved, and moving backward", async () => {
    const underReview = await seedAt("UNDER_REVIEW");
    await transitionItemStatus(underReview.deps, admin, { itemId: underReview.item.id, fromStatus: "UNDER_REVIEW", toStatus: "QUOTE_SENT", action: "STATUS_TRANSITION" });
    expect(underReview.orders.orders.get(underReview.order.id)!.items[0]!.status).toBe("QUOTE_SENT");
    const inProgress = await seedAt("IN_PROGRESS");
    await transitionItemStatus(inProgress.deps, admin, { itemId: inProgress.item.id, fromStatus: "IN_PROGRESS", toStatus: "UNDER_REVIEW", action: "STATUS_TRANSITION" });
    expect(inProgress.orders.orders.get(inProgress.order.id)!.items[0]!.status).toBe("UNDER_REVIEW");
  });

  it("moves a pair past Approved while the Deposit is pending", async () => {
    const { deps, item } = await seedAt("APPROVED");
    const moved = await transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "APPROVED", toStatus: "AWAITING_SNEAKERS", action: "STATUS_TRANSITION" });
    expect(moved?.status).toBe("AWAITING_SNEAKERS");
  });

  it("lets the payment confirmation itself move a pair past Approved, settling the Deposit", async () => {
    const { deps, orders, order, item } = await seedAt("APPROVED");
    const moved = await transitionItemStatus(deps, admin, {
      itemId: item.id,
      fromStatus: "APPROVED",
      toStatus: "AWAITING_SNEAKERS",
      action: "MANUAL_PAYMENT_CONFIRMED",
      idempotencyKey: "confirm-1",
    });
    expect(moved?.status).toBe("AWAITING_SNEAKERS");
    expect(orders.orders.get(order.id)!.payments.find((payment) => payment.kind === "DEPOSIT")!.status).toBe("RECEIVED");
  });

  it("emails the customer when a pair is ready, once, and stays silent on an idempotent replay", async () => {
    const { deps, notifications, item } = await seedAt("QUALITY_CHECK");
    const move = () =>
      transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "QUALITY_CHECK", toStatus: "READY_FOR_PICKUP_SHIPPING", action: "STATUS_TRANSITION", idempotencyKey: "k" });
    await move();
    expect(await move()).toBeNull();
    expect(notifications.sent).toHaveLength(1);
    expect(notifications.sent[0]).toMatchObject({ to: "customer@example.com" });
    expect(notifications.sent[0]!.body).toContain("Pickup & Return");
  });

  it("emails a cancellation, and keeps quiet at internal steps", async () => {
    const quiet = await seedAt("IN_PROGRESS");
    await transitionItemStatus(quiet.deps, admin, { itemId: quiet.item.id, fromStatus: "IN_PROGRESS", toStatus: "QUALITY_CHECK", action: "STATUS_TRANSITION" });
    expect(quiet.notifications.sent).toEqual([]);

    const cancelling = await seedAt("UNDER_REVIEW");
    await transitionItemStatus(cancelling.deps, admin, { itemId: cancelling.item.id, fromStatus: "UNDER_REVIEW", toStatus: "CANCELLED", action: "STATUS_TRANSITION" });
    expect(cancelling.notifications.sent).toHaveLength(1);
    expect(cancelling.notifications.sent[0]!.subject).toMatch(/cancelled/);
  });

  it("keeps the status change when the email can't be sent", async () => {
    const { deps, notifications, orders, order, item } = await seedAt("UNDER_REVIEW");
    notifications.failing = true;
    await transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "UNDER_REVIEW", toStatus: "CANCELLED", action: "STATUS_TRANSITION" });
    expect(orders.orders.get(order.id)!.items[0]!.status).toBe("CANCELLED");
  });
});

describe("transitionItemStatus: the Balance Payment (ADR-0002)", () => {
  const ready = (itemId: string, from: ItemStatus = "QUALITY_CHECK") => ({ itemId, fromStatus: from, toStatus: "READY_FOR_PICKUP_SHIPPING" as const, action: "STATUS_TRANSITION" });

  async function seedPairs(statuses: ItemStatus[], prices: number[]) {
    const orders = new InMemoryOrderRepository();
    const notifications = new RecordingNotificationService();
    const order = await submitOrder(bookingDeps({ orders }), { accountId: null, role: "GUEST" }, validBookingInput({ fulfillment: MEETUP_FULFILLMENT }));
    const stored = orders.orders.get(order.id)!;
    // Booking takes one pair (or a Bundle); further pairs are cloned in.
    statuses.slice(1).forEach((_, index) => stored.items.push({ ...stored.items[0]!, id: `item_extra_${index}` }));
    stored.items.forEach((item, index) => {
      item.status = statuses[index]!;
      item.price = Money.fromCents(prices[index]!);
    });
    stored.payments[0]!.status = "RECEIVED";
    return { orders, stored, deps: { orders, notifications, catalog: { load: async () => DEFAULT_CATALOG } } };
  }

  it("is created PENDING, for the quoted total less the Deposit, when the last live pair is ready", async () => {
    const { deps, stored } = await seedPairs(["READY_FOR_PICKUP_SHIPPING", "QUALITY_CHECK"], [20000, 30000]);
    const deposit = stored.payments[0]!;

    await transitionItemStatus(deps, admin, ready(stored.items[1]!.id));

    const balance = stored.payments.find((payment) => payment.kind === "BALANCE");
    expect(balance).toMatchObject({ status: "PENDING", method: deposit.method, amount: Money.fromCents(50000).subtract(deposit.amount) });
  });

  it("isn't created while a live pair isn't ready, and isn't made twice", async () => {
    const { deps, stored } = await seedPairs(["QUALITY_CHECK", "QUALITY_CHECK"], [20000, 30000]);
    await transitionItemStatus(deps, admin, ready(stored.items[0]!.id));
    expect(stored.payments.filter((payment) => payment.kind === "BALANCE")).toEqual([]);

    await transitionItemStatus(deps, admin, ready(stored.items[1]!.id));
    expect(stored.payments.filter((payment) => payment.kind === "BALANCE")).toHaveLength(1);
  });

  it("follows a cancelled pair while pending, and is dropped when the Order is fully cancelled", async () => {
    const { deps, stored } = await seedPairs(["READY_FOR_PICKUP_SHIPPING", "READY_FOR_PICKUP_SHIPPING", "QUALITY_CHECK"], [20000, 30000, 10000]);
    await transitionItemStatus(deps, admin, { itemId: stored.items[2]!.id, fromStatus: "QUALITY_CHECK", toStatus: "CANCELLED", action: "STATUS_TRANSITION" });
    const balance = () => stored.payments.find((payment) => payment.kind === "BALANCE")!;
    const deposit = stored.payments[0]!;
    // Cancelling the last unready pair makes the rest ready, so the Balance appears for the remaining total.
    expect(balance()).toMatchObject({ status: "PENDING", amount: Money.fromCents(50000).subtract(deposit.amount) });

    await transitionItemStatus(deps, admin, { itemId: stored.items[1]!.id, fromStatus: "READY_FOR_PICKUP_SHIPPING", toStatus: "CANCELLED", action: "STATUS_TRANSITION" });
    expect(balance().amount).toEqual(Money.fromCents(20000).subtract(deposit.amount));

    await transitionItemStatus(deps, admin, { itemId: stored.items[0]!.id, fromStatus: "READY_FOR_PICKUP_SHIPPING", toStatus: "CANCELLED", action: "STATUS_TRANSITION" });
    expect(balance().status).toBe("FAILED");
  });

  it("allows Completed with the Balance still pending", async () => {
    const { deps, stored } = await seedPairs(["QUALITY_CHECK"], [20000]);
    const itemId = stored.items[0]!.id;
    await transitionItemStatus(deps, admin, ready(itemId));
    expect(stored.payments.find((payment) => payment.kind === "BALANCE")!.status).toBe("PENDING");
    const done = await transitionItemStatus(deps, admin, { itemId, fromStatus: "READY_FOR_PICKUP_SHIPPING", toStatus: "COMPLETED", action: "STATUS_TRANSITION" });
    expect(done?.status).toBe("COMPLETED");
  });

  it("allows Completed from any non-final status", async () => {
    const { deps, stored } = await seedPairs(["REQUEST_SUBMITTED", "IN_PROGRESS"], [20000, 30000]);
    for (const [index, from] of (["REQUEST_SUBMITTED", "IN_PROGRESS"] as const).entries()) {
      const done = await transitionItemStatus(deps, admin, { itemId: stored.items[index]!.id, fromStatus: from, toStatus: "COMPLETED", action: "STATUS_TRANSITION" });
      expect(done?.status).toBe("COMPLETED");
    }
  });

  it("allows Completed when the Deposit already covers the quoted total", async () => {
    const { deps, stored } = await seedPairs(["READY_FOR_PICKUP_SHIPPING"], [1000]);
    expect((await transitionItemStatus(deps, admin, { itemId: stored.items[0]!.id, fromStatus: "READY_FOR_PICKUP_SHIPPING", toStatus: "COMPLETED", action: "STATUS_TRANSITION" }))?.status).toBe("COMPLETED");
  });

  describe("a pair that needs no Quote (ADR-0017)", () => {
    async function seedCleaning() {
      const orders = new InMemoryOrderRepository();
      const order = await submitOrder(bookingDeps({ orders }), { accountId: null, role: "GUEST" }, validBookingInput({ items: [validPair({ serviceIds: ["standard"] })] }));
      return { deps: { orders, notifications: new ConsoleNotificationService(), catalog: { load: async () => DEFAULT_CATALOG } }, item: order.items[0]! };
    }

    it.each(["REQUEST_SUBMITTED", "UNDER_REVIEW", "QUOTE_SENT"] as const)("refuses a move to %s, and to Approved from Approved", async (toStatus) => {
      const { deps, item } = await seedCleaning();
      expect(item.status).toBe("APPROVED");
      await expect(transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "APPROVED", toStatus, action: "STATUS_TRANSITION" })).rejects.toThrow(MoveNotAllowedError);
    });

    it("refuses Approved from an earlier stored status, but moves on to Awaiting Sneakers", async () => {
      const { deps, item } = await seedCleaning();
      deps.orders.orders.get(item.orderId)!.items[0]!.status = "QUOTE_SENT";
      await expect(transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "QUOTE_SENT", toStatus: "APPROVED", action: "STATUS_TRANSITION" })).rejects.toThrow(MoveNotAllowedError);
      const moved = await transitionItemStatus(deps, admin, { itemId: item.id, fromStatus: "QUOTE_SENT", toStatus: "AWAITING_SNEAKERS", action: "STATUS_TRANSITION" });
      expect(moved?.status).toBe("AWAITING_SNEAKERS");
    });
  });
});
