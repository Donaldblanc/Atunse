// Test double for the OrderRepository seam — lets use-case unit tests
// (ADR-0012's vertical slice) run with no real Postgres, per the build
// strategy's split between fast unit tests and real-DB integration tests.
// New Customer Accounts go into the shared InMemoryAccounts table, the
// same one the sign-in use-cases read, so tests can book → sign in → rebook.

import { InMemoryAccounts, InMemoryEmailTakenError } from "@/features/accounts/repositories/in-memory-repositories";
import { Money } from "@/shared/money/money";
import { AUTO_APPROVED_SET_PRICE, COLLECTION_COMPLETED, completionHold, liveEstimate, livePairs, MANUAL_PAYMENT_CONFIRMED, orderNumber, paymentReceivedNotification, planBalance, planVisitMoves, RETURN_COMPLETED, type Appointment, type AuditEntry, type Item, type ItemStatus, type Order, type Payment, type PaymentMethod } from "../domain";
import { DETAILS_EDITED, diffOrderDetails, isNoop, ORDER_CONTACT_EDITED, ORDER_NOTE_ADDED, ORDER_RESCHEDULED, type OrderDetailsInput } from "../order-details";
import { DEFAULT_CATALOG } from "../default-catalog";
import { quoteCheck } from "../service-catalog";
import {
  BundleNotFoundError,
  CompletionHeldError,
  EmailTakenError,
  ItemNotFoundError,
  ItemStatusChangedError,
  NoPendingPaymentError,
  OrderChangedError,
  OrderNotFoundError,
  PhotoKeyInUseError,
  AppointmentCancelledError,
  AppointmentMovedError,
  AppointmentNotFoundError,
  AppointmentNotScheduledError,
  ReturnAlreadyBookedError,
  type AdminNotification,
  type AppointmentWithOrder,
  type AwaitingPaymentRow,
  type AwaitingPayments,
  type BookedOrder,
  type CompletedVisit,
  type NewOrderInput,
  type OrderNote,
  type OrderRepository,
  type ScheduledAppointment,
  type StatusChange,
} from "./order-repository";

let nextId = 0;
function fakeId(prefix: string): string {
  nextId += 1;
  return `${prefix}_${nextId}`;
}

export class InMemoryOrderRepository implements OrderRepository {
  readonly orders = new Map<string, Order>();
  readonly appliedIdempotencyKeys = new Set<string>(); // `${itemId}:${key}`
  readonly auditEntries: (AuditEntry & { itemId: string; at?: Date })[] = [];
  /** Order-level audit entries (contact edits, notes, reschedules), newest last. */
  readonly orderAuditEntries: { orderId: string; action: string; actorAccountId: string | null; idempotencyKey: string | null; metadata: Record<string, unknown>; at: Date }[] = [];
  /** Notes about Orders; nothing writes them yet, so tests seed this directly. */
  readonly notes: (OrderNote & { orderId: string })[] = [];
  /** Every Notification written, newest last; recipient null means every admin. */
  readonly notifications: (AdminNotification & { recipientAccountId: string | null })[] = [];
  private lastNumber = 1000;
  private readonly orderIdsBySubmissionKey = new Map<string, string>();
  private readonly uploadKeysInUse = new Set<string>();

  constructor(readonly accounts: InMemoryAccounts = new InMemoryAccounts()) {}

  async create(input: NewOrderInput): Promise<{ order: Order; created: boolean }> {
    if (input.submissionKey) {
      const existing = await this.findBySubmissionKey(input.submissionKey);
      if (existing) return { order: existing, created: false };
    }

    // Mirror the database's unique indexes, checking before writing
    // anything, like the single Prisma transaction.
    const uploadKeys = input.items.flatMap((item) => item.photos.map((photo) => photo.uploadKey));
    if (new Set(uploadKeys).size !== uploadKeys.length || uploadKeys.some((key) => this.uploadKeysInUse.has(key))) {
      throw new PhotoKeyInUseError();
    }
    // The bundles table's foreign key refuses any id it lacks; the default catalog stands in for it.
    if (input.bundleId && !DEFAULT_CATALOG.bundles.some((bundle) => bundle.id === input.bundleId)) {
      throw new BundleNotFoundError(input.bundleId);
    }

    let accountId: string;
    if ("accountId" in input.owner) {
      accountId = input.owner.accountId;
    } else {
      try {
        accountId = this.accounts.add({ role: "CUSTOMER", name: input.contactName, ...input.owner.newCustomer }).id;
      } catch (err) {
        if (err instanceof InMemoryEmailTakenError) throw new EmailTakenError();
        throw err;
      }
    }

    const orderId = fakeId("order");
    this.lastNumber += 1;
    const order: Order = {
      id: orderId,
      number: this.lastNumber,
      accountId,
      contactName: input.contactName,
      contactEmail: input.contactEmail,
      contactPhone: input.contactPhone,
      birthMonth: input.birthMonth ?? null,
      birthYear: input.birthYear ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
      policyAcceptedAt: input.policyAcceptedAt,
      termsAcceptance: { ...input.terms, acknowledgments: { ...input.terms.acknowledgments }, acceptedAt: input.policyAcceptedAt },
      fulfillment: input.fulfillment,
      rush: input.rush,
      estimate: input.estimate,
      estimateIsMinimum: input.estimateIsMinimum,
      deposit: input.deposit,
      handoffFee: input.handoffFee ?? Money.zero(),
      handoffZone: input.handoffZone ?? null,
      accessNotes: input.fulfillment.method === "PICKUP" ? input.fulfillment.accessNotes : null,
      dropOffFee: Money.zero(),
      tax: Money.zero(),
      confirmationEmailSentAt: null,
      submissionFingerprint: input.submissionFingerprint,
      bundleId: input.bundleId,
      items: input.items.map((item) => {
        const itemId = fakeId("item");
        if (!item.requiresQuote) {
          this.auditEntries.push({
            itemId,
            action: AUTO_APPROVED_SET_PRICE,
            fromStatus: "REQUEST_SUBMITTED",
            toStatus: "APPROVED",
            actorAccountId: null,
            idempotencyKey: null,
            metadata: { priceCents: item.estimate.cents },
            at: new Date(),
          });
        }
        return {
          id: itemId,
          orderId,
          brand: item.brand,
          model: item.model,
          description: item.description,
          material: item.material,
          size: null,
          colorway: null,
          condition: null,
          serviceIds: item.serviceIds,
          estimate: item.estimate,
          status: item.requiresQuote ? "REQUEST_SUBMITTED" : "APPROVED",
          price: item.requiresQuote ? null : item.estimate,
          photoKeys: item.photos.map((photo) => photo.key),
        };
      }),
      payments: input.depositPayment
        ? [
            {
              id: fakeId("payment"),
              kind: "DEPOSIT",
              method: input.depositPayment.method,
              amount: input.depositPayment.amount,
              status: "PENDING",
              receivedAt: null,
              createdAt: new Date(),
            },
          ]
        : [],
      appointments: input.collection ? [{ id: fakeId("appointment"), kind: "COLLECTION", status: "SCHEDULED", notes: null, ...input.collection }] : [],
    };
    for (const key of uploadKeys) this.uploadKeysInUse.add(key);
    this.orders.set(order.id, order);
    this.notifications.push({
      id: fakeId("notification"),
      kind: "NEW_BOOKING",
      recipientAccountId: null,
      title: `New booking ${orderNumber(order.number)}`,
      body: input.alertBody,
      orderId: order.id,
      readAt: null,
      createdAt: new Date(),
    });
    if (input.submissionKey) this.orderIdsBySubmissionKey.set(input.submissionKey, order.id);
    return { order, created: true };
  }

  async listAdminNotifications(limit: number): Promise<{ notifications: AdminNotification[]; unreadCount: number }> {
    const mine = this.notifications.filter((n) => n.recipientAccountId === null);
    // Newest first; ties (same millisecond) fall back to insertion order, newest last written first.
    const newestFirst = mine.map((n, i) => ({ n, i })).sort((a, b) => b.n.createdAt.getTime() - a.n.createdAt.getTime() || b.i - a.i);
    return {
      notifications: newestFirst.slice(0, limit).map(({ n }) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, orderId: n.orderId, readAt: n.readAt, createdAt: n.createdAt })),
      unreadCount: mine.filter((n) => n.readAt === null).length,
    };
  }

  async markAdminNotificationsRead(ids: string[] | "all", at: Date): Promise<void> {
    for (const n of this.notifications) {
      if (n.recipientAccountId === null && n.readAt === null && (ids === "all" || ids.includes(n.id))) n.readAt = at;
    }
  }

  async findById(orderId: string): Promise<Order | null> {
    return this.orders.get(orderId) ?? null;
  }

  async findBySubmissionKey(submissionKey: string): Promise<Order | null> {
    const orderId = this.orderIdsBySubmissionKey.get(submissionKey);
    return orderId ? (this.orders.get(orderId) ?? null) : null;
  }

  async markConfirmationEmailSent(orderId: string, sentAt: Date): Promise<void> {
    const order = this.orders.get(orderId);
    if (order) order.confirmationEmailSentAt = sentAt;
  }

  async transitionItemStatus(params: {
    itemId: string;
    toStatus: Item["status"];
    entry: AuditEntry;
    receivesDeposit?: boolean;
    price?: Money;
    enforceCompletionHold?: boolean;
  }): Promise<Item | null> {
    const key = params.entry.idempotencyKey ? `${params.itemId}:${params.entry.idempotencyKey}` : null;
    if (key && this.appliedIdempotencyKeys.has(key)) return null;

    const item = [...this.orders.values()].flatMap((o) => o.items).find((i) => i.id === params.itemId);
    if (!item) throw new ItemNotFoundError(params.itemId);
    if (params.enforceCompletionHold && params.toStatus === "COMPLETED") {
      const reason = completionHold(this.orders.get(item.orderId)!);
      if (reason) throw new CompletionHeldError(reason);
    }
    if (params.entry.fromStatus && item.status !== params.entry.fromStatus) throw new ItemStatusChangedError(item.status);

    item.status = params.toStatus;
    if (params.price) item.price = params.price;
    if (key) this.appliedIdempotencyKeys.add(key);
    this.auditEntries.push({ ...params.entry, itemId: params.itemId, at: new Date() });
    if (params.receivesDeposit) {
      const deposit = this.orders.get(item.orderId)?.payments.find((p) => p.kind === "DEPOSIT" && p.status === "PENDING");
      if (deposit) {
        Object.assign(deposit, { status: "RECEIVED", receivedAt: new Date() });
        this.notifyPaymentReceived(this.orders.get(item.orderId)!, deposit);
      }
    }
    this.settleBalance(item.orderId);
    return item;
  }

  private notifyPaymentReceived(order: Order, payment: Payment): void {
    this.notifications.push({
      id: fakeId("notification"),
      kind: "PAYMENT_RECEIVED",
      recipientAccountId: null,
      ...paymentReceivedNotification({ orderNumber: order.number, kind: payment.kind, amountCents: payment.amount.cents, method: payment.method }),
      orderId: order.id,
      readAt: null,
      createdAt: new Date(),
    });
  }

  async ensureBalance(orderId: string): Promise<boolean> {
    if (!this.orders.has(orderId)) throw new OrderNotFoundError(orderId);
    return this.settleBalance(orderId, true);
  }

  /** Applies planBalance (domain.ts) to the Order, like the Prisma repository does inside its transaction. */
  private settleBalance(orderId: string, createOnly = false): boolean {
    const order = this.orders.get(orderId);
    if (!order) return false;
    const change = planBalance(order);
    if (createOnly && change.type !== "create") return false;
    switch (change.type) {
      case "create":
        order.payments.push({ id: fakeId("payment"), kind: "BALANCE", method: change.method, amount: change.amount, status: "PENDING", receivedAt: null, createdAt: new Date() });
        return true;
      case "update":
        Object.assign(order.payments.find((payment) => payment.id === change.paymentId)!, { amount: change.amount });
        return false;
      case "cancel":
        Object.assign(order.payments.find((payment) => payment.id === change.paymentId)!, { status: "FAILED" });
        return false;
      case "none":
        return false;
    }
  }

  async listBookedBetween(from: Date, to: Date): Promise<BookedOrder[]> {
    return [...this.orders.values()]
      .filter((order) => order.createdAt >= from && order.createdAt < to)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async summarizeBookedBetween(from: Date, to: Date): Promise<{ orders: number; value: Money }> {
    const live = (await this.listBookedBetween(from, to)).filter((order) => livePairs(order).length > 0);
    return { orders: live.length, value: live.reduce((sum, order) => sum.add(liveEstimate(order)), Money.zero()) };
  }

  async listRecent(limit: number): Promise<Order[]> {
    return [...this.orders.values()].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, limit);
  }

  async listByAccountId(accountId: string): Promise<Order[]> {
    return [...this.orders.values()]
      .filter((order) => order.accountId === accountId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  async countByAccountId(accountId: string): Promise<number> {
    return [...this.orders.values()].filter((order) => order.accountId === accountId).length;
  }

  async listAppointmentsBetween(from: Date, to: Date): Promise<ScheduledAppointment[]> {
    return [...this.orders.values()]
      .flatMap((order) =>
        order.appointments
          .filter((appointment) => appointment.status === "SCHEDULED" && appointment.startsAt >= from && appointment.startsAt < to)
          .map((appointment) => ({
            ...appointment,
            order: { id: order.id, number: order.number, contactName: order.contactName, itemStatuses: order.items.map((item) => item.status) },
          })),
      )
      .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  }

  async countItemsByStatus(): Promise<Partial<Record<ItemStatus, number>>> {
    const counts: Partial<Record<ItemStatus, number>> = {};
    for (const item of [...this.orders.values()].flatMap((order) => order.items)) {
      counts[item.status] = (counts[item.status] ?? 0) + 1;
    }
    return counts;
  }

  /** The Deposits and Balances that are PENDING on an Order with a live pair: the one rule behind the summary, the list and confirmPayment. */
  private awaitingPayments(): { order: Order; payment: Payment }[] {
    return [...this.orders.values()]
      .filter((order) => livePairs(order).length > 0)
      .flatMap((order) =>
        order.payments.filter((payment) => (payment.kind === "DEPOSIT" || payment.kind === "BALANCE") && payment.status === "PENDING").map((payment) => ({ order, payment })),
      );
  }

  async summarizeAwaitingPayments(): Promise<AwaitingPayments> {
    const pending = this.awaitingPayments().map(({ payment }) => payment);
    const byMethod: Record<PaymentMethod, number> = { ZELLE: 0, CASH: 0, CARD: 0, APPLE_PAY: 0 };
    for (const payment of pending) byMethod[payment.method] += 1;
    return {
      payments: pending.length,
      amount: pending.reduce((sum, payment) => sum.add(payment.amount), Money.zero()),
      byMethod,
    };
  }

  async listOrderNotes(orderId: string): Promise<OrderNote[]> {
    return this.notes
      .filter((note) => note.orderId === orderId)
      .map(({ id, body, createdAt }) => ({ id, body, createdAt }))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listStatusChanges(orderId: string): Promise<StatusChange[]> {
    const itemIds = new Set(this.orders.get(orderId)?.items.map((item) => item.id));
    return this.auditEntries
      .filter((entry) => itemIds.has(entry.itemId) && entry.toStatus !== null && entry.toStatus !== entry.fromStatus)
      .map((entry) => ({ itemId: entry.itemId, toStatus: entry.toStatus!, at: entry.at ?? new Date(0) }))
      .sort((a, b) => a.at.getTime() - b.at.getTime());
  }

  async findAppointment(appointmentId: string): Promise<AppointmentWithOrder | null> {
    for (const order of this.orders.values()) {
      const appointment = order.appointments.find((candidate) => candidate.id === appointmentId);
      if (appointment) return { appointment, order };
    }
    return null;
  }

  async completeAppointment(params: { appointmentId: string; actorAccountId: string | null }): Promise<CompletedVisit> {
    const found = await this.findAppointment(params.appointmentId);
    if (!found) throw new AppointmentNotFoundError(params.appointmentId);
    const { appointment, order } = found;
    if (appointment.status === "CANCELLED") throw new AppointmentCancelledError();
    if (appointment.status === "COMPLETED") return { appointment, moves: [], stays: [], alreadyCompleted: true };
    appointment.status = "COMPLETED";

    const plan = planVisitMoves(quoteCheck(DEFAULT_CATALOG), appointment.kind, order);
    const reason = appointment.kind === "COLLECTION" ? COLLECTION_COMPLETED : RETURN_COMPLETED;
    for (const move of plan.moves) {
      order.items.find((item) => item.id === move.itemId)!.status = move.to;
      const key = `visit:${appointment.id}`;
      this.appliedIdempotencyKeys.add(`${move.itemId}:${key}`);
      this.auditEntries.push({
        action: "STATUS_TRANSITION",
        fromStatus: move.from,
        toStatus: move.to,
        actorAccountId: params.actorAccountId,
        idempotencyKey: key,
        metadata: { reason },
        itemId: move.itemId,
        at: new Date(),
      });
    }
    return { appointment, ...plan, alreadyCompleted: false };
  }

  async listAwaitingPayments(): Promise<AwaitingPaymentRow[]> {
    return this.awaitingPayments()
      .map(({ order, payment }) => ({
        paymentId: payment.id,
        kind: payment.kind as AwaitingPaymentRow["kind"],
        orderId: order.id,
        number: order.number,
        contactName: order.contactName,
        createdAt: order.createdAt,
        payment: { method: payment.method, amount: payment.amount },
      }))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async listWithItemsIn(statuses: ItemStatus[]): Promise<Order[]> {
    return [...this.orders.values()]
      .filter((order) => order.items.some((item) => statuses.includes(item.status)))
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async confirmPayment(params: { paymentId: string; method: PaymentMethod; actorAccountId: string | null; idempotencyKey: string }): Promise<boolean> {
    const order = [...this.orders.values()].find((candidate) => candidate.payments.some((payment) => payment.id === params.paymentId));
    if (!order) throw new NoPendingPaymentError(params.paymentId);
    const keyOf = (itemId: string) => `${itemId}:${params.idempotencyKey}`;
    if (order.items.some((item) => this.appliedIdempotencyKeys.has(keyOf(item.id)))) return false;

    const awaiting = this.awaitingPayments().find((entry) => entry.payment.id === params.paymentId);
    if (!awaiting) throw new NoPendingPaymentError(params.paymentId);

    Object.assign(awaiting.payment, { status: "RECEIVED", receivedAt: new Date(), method: params.method });
    this.notifyPaymentReceived(order, awaiting.payment);
    for (const item of livePairs(order)) {
      this.appliedIdempotencyKeys.add(keyOf(item.id));
      this.auditEntries.push({
        action: MANUAL_PAYMENT_CONFIRMED,
        fromStatus: item.status,
        toStatus: item.status,
        actorAccountId: params.actorAccountId,
        idempotencyKey: params.idempotencyKey,
        metadata: { paymentId: params.paymentId, kind: awaiting.payment.kind, method: params.method },
        itemId: item.id,
      });
    }
    return true;
  }

  async updateOrderDetails(params: {
    orderId: string;
    expectedUpdatedAt: Date;
    details: OrderDetailsInput;
    actorAccountId: string | null;
    idempotencyKey: string;
  }): Promise<"updated" | "unchanged" | "already-applied"> {
    const order = this.orders.get(params.orderId);
    if (!order) throw new OrderNotFoundError(params.orderId);
    const contactKey = `${params.idempotencyKey}:contact`;
    if (order.items.some((item) => this.appliedIdempotencyKeys.has(`${item.id}:${params.idempotencyKey}`))) return "already-applied";
    if (this.orderAuditEntries.some((entry) => entry.orderId === order.id && entry.idempotencyKey === contactKey)) return "already-applied";
    if (order.updatedAt.getTime() !== params.expectedUpdatedAt.getTime()) throw new OrderChangedError();
    const stranger = params.details.pairs.find((pair) => !order.items.some((item) => item.id === pair.itemId));
    if (stranger) throw new ItemNotFoundError(stranger.itemId);

    const diff = diffOrderDetails(order, params.details);
    if (isNoop(diff)) return "unchanged";

    const { contact, address, pairs } = params.details;
    order.contactName = contact.name;
    order.contactEmail = contact.email;
    order.contactPhone = contact.phone;
    if (address && order.fulfillment.method !== "MEETUP") order.fulfillment = { ...order.fulfillment, address: { ...address } };
    // A later edit must see a later stamp even inside the same millisecond.
    order.updatedAt = new Date(Math.max(Date.now(), order.updatedAt.getTime() + 1));
    for (const { itemId, ...fields } of pairs) Object.assign(order.items.find((item) => item.id === itemId)!, fields);

    const record = (itemId: string, action: string, key: string, metadata: Record<string, unknown>) => {
      this.appliedIdempotencyKeys.add(`${itemId}:${key}`);
      this.auditEntries.push({ itemId, action, fromStatus: null, toStatus: null, actorAccountId: params.actorAccountId, idempotencyKey: key, metadata, at: new Date() });
    };
    for (const change of diff.pairs) record(change.itemId, DETAILS_EDITED, params.idempotencyKey, { changes: change.changes });
    if (diff.contact.length > 0) this.recordOrderAudit(order.id, ORDER_CONTACT_EDITED, params.actorAccountId, { fields: diff.contact }, contactKey);
    return "updated";
  }

  async addOrderNote(params: { orderId: string; authorAccountId: string | null; body: string }): Promise<OrderNote> {
    if (!this.orders.has(params.orderId)) throw new OrderNotFoundError(params.orderId);
    const note = { id: fakeId("note"), orderId: params.orderId, body: params.body, createdAt: new Date() };
    this.notes.push(note);
    this.recordOrderAudit(params.orderId, ORDER_NOTE_ADDED, params.authorAccountId, { noteId: note.id, length: params.body.length });
    return { id: note.id, body: note.body, createdAt: note.createdAt };
  }

  async findByItemId(itemId: string): Promise<Order | null> {
    return [...this.orders.values()].find((order) => order.items.some((item) => item.id === itemId)) ?? null;
  }

  async rescheduleAppointment(params: { appointmentId: string; expectedStartsAt: Date; startsAt: Date; endsAt: Date; actorAccountId: string | null }) {
    const found = await this.findAppointment(params.appointmentId);
    if (!found) throw new AppointmentNotFoundError(params.appointmentId);
    const { appointment } = found;
    if (appointment.status !== "SCHEDULED") throw new AppointmentNotScheduledError(appointment.status);
    if (appointment.startsAt.getTime() === params.startsAt.getTime()) return { appointment, changed: false };
    if (appointment.startsAt.getTime() !== params.expectedStartsAt.getTime()) throw new AppointmentMovedError();
    this.recordOrderAudit(found.order.id, ORDER_RESCHEDULED, params.actorAccountId, {
      appointmentId: appointment.id,
      kind: appointment.kind,
      from: { startsAt: appointment.startsAt.toISOString(), endsAt: appointment.endsAt.toISOString() },
      to: { startsAt: params.startsAt.toISOString(), endsAt: params.endsAt.toISOString() },
    });
    appointment.startsAt = params.startsAt;
    appointment.endsAt = params.endsAt;
    return { appointment, changed: true };
  }

  private recordOrderAudit(orderId: string, action: string, actorAccountId: string | null, metadata: Record<string, unknown>, idempotencyKey: string | null = null) {
    this.orderAuditEntries.push({ orderId, action, actorAccountId, idempotencyKey, metadata, at: new Date() });
  }

  async bookReturnAppointment(params: { orderId: string; startsAt: Date; endsAt: Date }) {
    const order = this.orders.get(params.orderId);
    if (!order) throw new OrderNotFoundError(params.orderId);
    const existing = order.appointments.find((appointment) => appointment.kind === "RETURN");
    if (existing?.status === "CANCELLED") {
      Object.assign(existing, { status: "SCHEDULED", startsAt: params.startsAt, endsAt: params.endsAt, notes: null });
      return { appointment: existing, created: true };
    }
    if (existing) {
      if (existing.status === "SCHEDULED" && existing.startsAt.getTime() === params.startsAt.getTime()) return { appointment: existing, created: false };
      throw new ReturnAlreadyBookedError();
    }
    const appointment: Appointment = { id: fakeId("appointment"), kind: "RETURN", status: "SCHEDULED", notes: null, startsAt: params.startsAt, endsAt: params.endsAt };
    order.appointments.push(appointment);
    return { appointment, created: true };
  }
}
