import type { ActingUser } from "@/features/accounts/authz";
import { requireRole } from "@/features/accounts/authz";
import { SHOP_TIMEZONE } from "@/features/orders/calendar-date";
import { FULFILLMENT_LABELS, orderNumber, PAYMENT_METHOD_LABELS, type PaymentMethod } from "@/features/orders/domain";
import { itemRequiresQuote, type CatalogSource } from "@/features/orders/service-catalog";
import type { OrderRepository } from "@/features/orders/repositories/order-repository";
import { bookedDay, servicesSummary } from "./get-admin-overview";
import { summarizeReturnVisit, type ReturnVisitSummary } from "./return-booking";

// The three lists behind the Overview's Needs Attention items (?attention=…).
// Rows are plain serialisable values (dates already formatted in shop
// time) because Pending Payments hands them to a client component.

export const ATTENTION_PANELS = ["pending-payments", "ready-to-return", "needs-quote"] as const;
export type AttentionPanelId = (typeof ATTENTION_PANELS)[number];

export function parseAttentionPanel(value: string | string[] | undefined): AttentionPanelId | null {
  return ATTENTION_PANELS.find((id) => id === value) ?? null;
}

export type AttentionPanelDeps = { orders: Pick<OrderRepository, "listAwaitingPayments" | "listWithItemsIn">; catalog: CatalogSource };

export interface PendingPaymentRow {
  paymentId: string;
  kind: "DEPOSIT" | "BALANCE";
  orderId: string;
  reference: string;
  customerName: string;
  method: PaymentMethod;
  methodLabel: string;
  /** The Deposit or Balance amount, e.g. "$120". */
  amount: string;
  bookedOn: string;
}

/** Deposits and Balances that are PENDING, oldest booking first: the same set the Overview counts (summarizeAwaitingPayments). */
export async function getPendingPayments(deps: AttentionPanelDeps, actingUser: ActingUser): Promise<PendingPaymentRow[]> {
  requireRole(actingUser, "ADMIN");
  const awaiting = await deps.orders.listAwaitingPayments();
  return awaiting.map((row) => ({
    paymentId: row.paymentId,
    kind: row.kind,
    orderId: row.orderId,
    reference: orderNumber(row.number),
    customerName: row.contactName,
    method: row.payment.method,
    methodLabel: PAYMENT_METHOD_LABELS[row.payment.method],
    amount: row.payment.amount.format(),
    bookedOn: bookedDay.format(row.createdAt),
  }));
}

export interface ReadyToReturnRow {
  orderId: string;
  reference: string;
  customerName: string;
  /** How many of the Order's pairs are ready to go back. */
  pairsReady: number;
  fulfillment: string;
  bookedOn: string;
  /** Pickup & Return only: can DJ's Return be booked now, is it booked (with when), or n/a (Mail-In ships). */
  returnVisit: ReturnVisitSummary;
}

/** Orders with pairs in Ready for Drop-Off/Shipping, oldest first. */
export async function getReadyToReturn(deps: AttentionPanelDeps, actingUser: ActingUser): Promise<ReadyToReturnRow[]> {
  requireRole(actingUser, "ADMIN");
  const orders = await deps.orders.listWithItemsIn(["READY_FOR_PICKUP_SHIPPING"]);
  return orders.map((order) => ({
    orderId: order.id,
    reference: orderNumber(order.number),
    customerName: order.contactName,
    pairsReady: order.items.filter((item) => item.status === "READY_FOR_PICKUP_SHIPPING").length,
    fulfillment: FULFILLMENT_LABELS[order.fulfillment.method],
    bookedOn: bookedDay.format(order.createdAt),
    returnVisit: summarizeReturnVisit(order),
  }));
}

export interface NeedsQuoteRow {
  itemId: string;
  orderId: string;
  reference: string;
  customerName: string;
  /** e.g. "Nike Air Max 90", or "Sneakers" when the customer named none. */
  pair: string;
  services: string;
  bookedOn: string;
}

/** Pairs waiting on the owner's review or quote (the Overview's Needs a Quote count), oldest booking first. */
export async function getNeedsQuote(deps: AttentionPanelDeps, actingUser: ActingUser): Promise<NeedsQuoteRow[]> {
  requireRole(actingUser, "ADMIN");
  const catalog = await deps.catalog.load();
  const orders = await deps.orders.listWithItemsIn(["REQUEST_SUBMITTED", "UNDER_REVIEW"]);
  return orders.flatMap((order) =>
    order.items
      .filter((item) => (item.status === "REQUEST_SUBMITTED" || item.status === "UNDER_REVIEW") && itemRequiresQuote(catalog, item.serviceIds))
      .map((item) => ({
        itemId: item.id,
        orderId: order.id,
        reference: orderNumber(order.number),
        customerName: order.contactName,
        pair: [item.brand, item.model].filter(Boolean).join(" ") || "Sneakers",
        services: servicesSummary(catalog, [item.serviceIds]),
        bookedOn: bookedDay.format(order.createdAt),
      })),
  );
}

/** One panel's rows, tagged with the panel they belong to. */
export type AttentionPanelData =
  | { panel: "pending-payments"; rows: PendingPaymentRow[] }
  | { panel: "ready-to-return"; rows: ReadyToReturnRow[] }
  | { panel: "needs-quote"; rows: NeedsQuoteRow[] };

/** The rows behind `panel`, so the page can load them alongside its other reads rather than after them. */
export async function getAttentionPanel(deps: AttentionPanelDeps, actingUser: ActingUser, panel: AttentionPanelId): Promise<AttentionPanelData> {
  switch (panel) {
    case "pending-payments":
      return { panel, rows: await getPendingPayments(deps, actingUser) };
    case "ready-to-return":
      return { panel, rows: await getReadyToReturn(deps, actingUser) };
    case "needs-quote":
      return { panel, rows: await getNeedsQuote(deps, actingUser) };
  }
}
