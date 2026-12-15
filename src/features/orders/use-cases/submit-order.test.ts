import { describe, expect, it, vi } from "vitest";
import { UnauthorizedError } from "@/features/accounts/authz";
import { orderNumber, pairsPhrase } from "../domain";
import { DEFAULT_CATALOG, DEFAULT_SITE_SETTINGS } from "../default-catalog";
import {
  BookingValidationError,
  FulfillmentMethodUnavailableError,
  PolicyNotAcceptedError,
  SlotOutsideHoursError,
  SignInRequiredError,
  SubmissionConflictError,
  submitOrder,
} from "./submit-order";
import { JPEG_BYTES } from "@/shared/storage/in-memory-file-storage";
import { TERMS_AGREEMENT } from "@/shared/legal-documents";
import { AGE_REQUIREMENT_MESSAGE } from "../age";
import { ADULT_BIRTH, bookingDeps, FIXED_NOW, validBookingInput, validBundleInput, validPair } from "./test-fixtures";

const guest = { accountId: null, role: "GUEST" as const };
const mailInAddress = { line1: "1 Elm St", line2: null, city: "Austin", state: "TX", zip: "73301" };

describe("submitOrder", () => {
  it("creates an order with one REQUEST_SUBMITTED item as a guest", async () => {
    const order = await submitOrder(
      bookingDeps(),
      guest,
      validBookingInput({ items: [validPair({ serviceIds: ["oxidation"] })] }),
    );
    expect(order.items).toHaveLength(1);
    expect(order.items[0]?.status).toBe("REQUEST_SUBMITTED");
    expect(order.items[0]?.brand).toBe("Nike Air Force 1");
    expect(order.items[0]?.description).toBe("scuffed toe box");
    expect(order.contactName).toBe("Jordan Smith");
  });

  it("auto-approves at the published estimate when every Service is cleaning/add-on (ADR-0017)", async () => {
    const deps = bookingDeps();
    const order = await submitOrder(deps, guest, validBookingInput({ items: [validPair({ serviceIds: ["standard"] })] }));
    expect(order.items).toHaveLength(1);
    expect(order.items[0]?.status).toBe("APPROVED");
    expect(order.items[0]?.price?.cents).toBe(order.items[0]?.estimate.cents);
    expect(deps.orders.auditEntries).toContainEqual(
      expect.objectContaining({ itemId: order.items[0]!.id, action: "AUTO_APPROVED_SET_PRICE", fromStatus: "REQUEST_SUBMITTED", toStatus: "APPROVED", actorAccountId: null }),
    );
  });

  it("still requires a Quote when a restoration Service is mixed with a cleaning Service (ADR-0017)", async () => {
    const order = await submitOrder(
      bookingDeps(),
      guest,
      validBookingInput({ items: [validPair({ serviceIds: ["standard", "oxidation"] })] }),
    );
    expect(order.items).toHaveLength(1);
    expect(order.items[0]?.status).toBe("REQUEST_SUBMITTED");
  });

  it("rejects submission without policy acceptance", async () => {
    await expect(submitOrder(bookingDeps(), guest, validBookingInput({ policyAccepted: false }))).rejects.toThrow(
      PolicyNotAcceptedError,
    );
  });

  it.each([
    ["none", []],
    ["only some", ["pricing", "restorationResults"]],
    ["unknown ids", ["pricing", "restorationResults", "materialRisks", "something-else"]],
  ])("rejects a booking that acknowledged %s of the risks, even with the Terms Agreement ticked", async (_label, acknowledgedTerms) => {
    const deps = bookingDeps();
    await expect(submitOrder(deps, guest, validBookingInput({ acknowledgedTerms }))).rejects.toThrow(PolicyNotAcceptedError);
    await expect(submitOrder(deps, guest, validBookingInput({ acknowledgedTerms }))).rejects.toThrow("Reload the page");
  });

  it.each([
    ["an older agreement version", "2026-01-01-v0"],
    ["no version (a tab from before versions were sent)", ""],
  ])("rejects a booking that accepted %s", async (_label, termsVersion) => {
    await expect(submitOrder(bookingDeps(), guest, validBookingInput({ termsVersion }))).rejects.toThrow(PolicyNotAcceptedError);
  });

  it("records exactly which agreement was accepted, when, and each acknowledgment (ADR-0015)", async () => {
    const order = await submitOrder(bookingDeps(), guest, validBookingInput());
    expect(order.termsAcceptance).toEqual({
      version: TERMS_AGREEMENT.version,
      url: TERMS_AGREEMENT.href,
      sha256: TERMS_AGREEMENT.sha256,
      acceptedAt: FIXED_NOW,
      acknowledgments: { pricing: true, restorationResults: true, materialRisks: true, structuralLimitations: true },
    });
    expect(order.policyAcceptedAt).toEqual(FIXED_NOW);
  });

  it("tells the customer in the confirmation email which agreement version they accepted", async () => {
    const deps = bookingDeps();
    await submitOrder(deps, guest, validBookingInput());
    expect(deps.notifications.sent[0]!.body).toContain(`${TERMS_AGREEMENT.title} (version ${TERMS_AGREEMENT.version})`);
  });

  it("tells the customer in the confirmation email how to cancel", async () => {
    const withInbox = bookingDeps({ ownerInbox: "shop@example.com" });
    await submitOrder(withInbox, guest, validBookingInput());
    expect(withInbox.notifications.sent.find((m) => m.to === "customer@example.com")!.body).toContain(
      "Need to cancel your booking or close your account? Email us at shop@example.com.",
    );

    const noInbox = bookingDeps();
    await submitOrder(noInbox, guest, validBookingInput());
    expect(noInbox.notifications.sent[0]!.body).toContain("Need to cancel your booking or close your account? Reply to this email.");
  });

  it("rejects an admin trying to submit an order as themselves", async () => {
    await expect(submitOrder(bookingDeps(), { accountId: "acc_1", role: "ADMIN" }, validBookingInput())).rejects.toThrow(
      UnauthorizedError,
    );
  });

  describe("account ownership (ADR-0014)", () => {
    const secondPhoto = (input: ReturnType<typeof validBookingInput>) => {
      input.items = [{ ...input.items[0]!, photoKeys: ["bookings/0b6e8c1e-3f7a-4c2d-9e1b-5a4f3c2d1e0f/1.jpg"] }];
      return input;
    };

    it("creates a Customer Account for a new email, stored lowercased", async () => {
      const deps = bookingDeps();
      const input = validBookingInput({ contact: { ...ADULT_BIRTH, name: "Jordan", email: "Jordan@Example.com", phone: "2125550142" } });
      const order = await submitOrder(deps, guest, input);

      expect(await deps.accounts.findCustomerByEmail("jordan@example.com")).toEqual({
        id: order.accountId,
        email: "jordan@example.com",
      });
      expect(order.contactEmail).toBe("Jordan@Example.com");
    });

    it("with customer login ON, asks a signed-out booking with a registered email to sign in, creating nothing", async () => {
      const deps = bookingDeps({ customerSignInEnabled: true });
      await submitOrder(deps, guest, validBookingInput());

      const again = secondPhoto(validBookingInput({ contact: { ...ADULT_BIRTH, name: "Other", email: "CUSTOMER@example.com", phone: "2125550199" } }));
      await expect(submitOrder(deps, guest, again)).rejects.toThrow(SignInRequiredError);
      expect(deps.orders.orders.size).toBe(1);
    });

    it("with customer login OFF, attaches a registered email's booking to that Account", async () => {
      const deps = bookingDeps({ customerSignInEnabled: false });
      const first = await submitOrder(deps, guest, validBookingInput());
      const second = await submitOrder(deps, guest, secondPhoto(validBookingInput()));
      expect(second.accountId).toBe(first.accountId);
      expect(deps.orders.orders.size).toBe(2);
    });

    it.each([true, false])(
      "books an admin's email into a separate Customer Account, never the Admin Account (login %s)",
      async (customerSignInEnabled) => {
        const deps = bookingDeps({ customerSignInEnabled });
        const admin = deps.accounts.add({ role: "ADMIN", email: "owner@restoredbydj.com" });

        const order = await submitOrder(
          deps,
          guest,
          validBookingInput({ contact: { ...ADULT_BIRTH, name: "DJ", email: "Owner@RestoredByDJ.com", phone: "2125550100" } }),
        );
        expect(order.accountId).not.toBe(admin.id);
        expect(deps.accounts.accounts.find((a) => a.id === order.accountId)).toMatchObject({
          role: "CUSTOMER",
          email: "owner@restoredbydj.com",
        });
      },
    );

    it("books a signed-in customer into their own Account when the email is theirs", async () => {
      const deps = bookingDeps({ customerSignInEnabled: true });
      const first = await submitOrder(deps, guest, validBookingInput());
      const customer = { accountId: first.accountId, role: "CUSTOMER" as const };

      const second = await submitOrder(deps, customer, secondPhoto(validBookingInput()));
      expect(second.accountId).toBe(first.accountId);
    });

    it("ignores a signed-in session when the booking is under someone else's email (shared browser)", async () => {
      const deps = bookingDeps({ customerSignInEnabled: true });
      const first = await submitOrder(deps, guest, validBookingInput());
      const customer = { accountId: first.accountId, role: "CUSTOMER" as const };

      const friend = secondPhoto(validBookingInput({ contact: { ...ADULT_BIRTH, name: "Friend", email: "friend@example.com", phone: "2125550177" } }));
      const second = await submitOrder(deps, customer, friend);
      expect(second.accountId).not.toBe(first.accountId);
      expect((await deps.accounts.findCustomerByEmail("friend@example.com"))?.id).toBe(second.accountId);
    });

    it("recovers when a concurrent first booking takes the email between lookup and insert", async () => {
      const deps = bookingDeps({ customerSignInEnabled: false });
      // The lookup says "new", but the account appears before the insert.
      const lookup = deps.accounts.findCustomerByEmail.bind(deps.accounts);
      let calls = 0;
      deps.accounts.findCustomerByEmail = async (email) => {
        calls += 1;
        if (calls === 1) {
          deps.accounts.add({ role: "CUSTOMER", email });
          return null;
        }
        return lookup(email);
      };

      const order = await submitOrder(deps, guest, validBookingInput());
      expect(order.accountId).toBe((await lookup("customer@example.com"))?.id);
      expect(deps.accounts.accounts.filter((a) => a.email === "customer@example.com")).toHaveLength(1);
    });

    it("refuses photo keys already attached to another booking", async () => {
      const deps = bookingDeps();
      await submitOrder(deps, guest, validBookingInput());

      const stolen = validBookingInput({ contact: { ...ADULT_BIRTH, name: "Eve", email: "eve@example.com", phone: "2125550100" } });
      await expect(submitOrder(deps, guest, stolen)).rejects.toThrow(/already attached to another booking/);
      await expect(submitOrder(deps, guest, stolen)).rejects.toMatchObject({ code: "PHOTOS_IN_USE" });
    });
  });

  describe("pricing", () => {
    it("computes the estimate and 50% Deposit from the server catalog, with Suede and Rush", async () => {
      const input = validBookingInput({ rush: true });
      input.items = [{ ...input.items[0]!, material: "Suede", serviceIds: ["standard", "oxidation"] }];
      const order = await submitOrder(bookingDeps(), guest, input);

      // 30 standard + 25 oxidation + 10 suede = 65 per pair; + 20 rush + 15 Manhattan pickup & return (under $100) = 100
      expect(order.items[0]?.estimate.cents).toBe(6500);
      expect(order.estimate.cents).toBe(10000);
      expect(order.estimateIsMinimum).toBe(true);
      expect(order.deposit.cents).toBe(5000);
    });

    it("rejects invalid Service selections as a booking validation error", async () => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, serviceIds: ["standard", "premium"] }];
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(BookingValidationError);
    });

    it("adds a pair's Add-ons to its estimate and keeps them on the Item", async () => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, serviceIds: ["premium", "laces", "waterproofing"] }];
      const order = await submitOrder(bookingDeps(), guest, input);
      expect(order.items[0]!.serviceIds).toEqual(["premium", "laces", "waterproofing"]);
      // + 15 Manhattan pickup & return: the $70 subtotal is under $100
      expect(order.estimate.cents).toBe(5000 + 1500 + 500 + 1500);
      expect(order.deposit.cents).toBe(4250);
    });

    it("refuses Add-ons booked on their own", async () => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, serviceIds: ["laces"] }];
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow("Add-ons go with a cleaning or restoration service");
    });

    it("rejects an unknown material", async () => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, material: "Velvet" }];
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(BookingValidationError);
    });
  });

  describe("photos", () => {
    it.each([
      ["no photos", []],
      ["a key the server didn't mint", ["../../etc/passwd"]],
      ["too many photos", Array.from({ length: 11 }, (_, i) => `bookings/0b6e8c1e-3f7a-4c2d-9e1b-5a4f3c2d1e0f/${i}.jpg`)],
    ])("rejects %s", async (_label, photoKeys) => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, photoKeys }];
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(BookingValidationError);
    });
  });

  describe("uploaded photo verification (#77)", () => {
    const uploadKey = "bookings/9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d/0.jpg";
    const withPhoto = (key: string) => {
      const input = validBookingInput();
      input.items = [{ ...input.items[0]!, photoKeys: [key] }];
      return input;
    };

    it("refuses a photo key with nothing uploaded behind it, with a code telling the client to re-upload", async () => {
      const deps = bookingDeps();
      const attempt = submitOrder(deps, guest, withPhoto(uploadKey));
      await expect(attempt).rejects.toThrow(/didn't finish uploading/);
      await expect(attempt).rejects.toMatchObject({ code: "PHOTOS_NOT_UPLOADED" });
      expect(deps.orders.orders.size).toBe(0);
    });

    it("refuses bytes that aren't the image type the key promises", async () => {
      const deps = bookingDeps();
      deps.storage.put(uploadKey, new TextEncoder().encode("<html>not a photo</html>"), "image/jpeg");
      await expect(submitOrder(deps, guest, withPhoto(uploadKey))).rejects.toThrow(/aren't valid/);
      expect(deps.orders.orders.size).toBe(0);
    });

    it("refuses a stored Content-Type that isn't the key's image type, even with image bytes", async () => {
      const deps = bookingDeps();
      deps.storage.put(uploadKey, JPEG_BYTES, "text/html");
      await expect(submitOrder(deps, guest, withPhoto(uploadKey))).rejects.toThrow(/aren't valid/);
    });

    it("keeps a verified copy the upload target can't reach, so overwriting the upload afterwards changes nothing", async () => {
      const deps = bookingDeps();
      deps.storage.put(uploadKey);
      const order = await submitOrder(deps, guest, withPhoto(uploadKey));

      const [storedKey] = order.items[0]!.photoKeys;
      expect(storedKey).toMatch(/^photos\/[0-9a-f-]{36}\/0\.jpg$/);
      // The upload target is still valid for a few minutes: swap the bytes.
      deps.storage.put(uploadKey, new TextEncoder().encode("<html>swapped</html>"), "image/jpeg");
      expect(deps.storage.objects.get(storedKey!)?.bytes).toEqual(JPEG_BYTES);
    });
  });

  describe("fulfillment", () => {
    it("rejects Pickup outside NY/NJ/CT", async () => {
      const input = validBookingInput({
        fulfillment: { method: "PICKUP", address: mailInAddress, date: "2026-10-03", slot: "4:30 PM – 5:00 PM", accessNotes: null },
      });
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(/only available in NY, NJ and CT/);
    });

    it("rejects a pickup date in the past or today (New York time) but accepts tomorrow (ADR-0018)", async () => {
      const base = validBookingInput().fulfillment;
      if (base.method !== "PICKUP") throw new Error("fixture must be a pickup");
      await expect(
        submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: { ...base, date: "2026-09-30" } })),
      ).rejects.toThrow(BookingValidationError);
      await expect(
        submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: { ...base, date: "2026-10-01" } })),
      ).rejects.toThrow("Choose a collection date from tomorrow onward.");
      await expect(
        submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: { ...base, date: "2026-10-02" } })),
      ).resolves.toBeDefined();
    });

    it("rejects an impossible date and a slot outside the pickup window", async () => {
      const base = validBookingInput().fulfillment;
      if (base.method !== "PICKUP") throw new Error("fixture must be a pickup");
      await expect(
        submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: { ...base, date: "2026-02-30" } })),
      ).rejects.toThrow(BookingValidationError);
      await expect(
        submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: { ...base, slot: "7:30 AM – 8:00 AM" } })),
      ).rejects.toThrow(BookingValidationError);
    });

    it("judges 'tomorrow' by New York's clock: at 9:45 PM EDT a same-day slot is refused, tomorrow's is fine", async () => {
      const base = validBookingInput().fulfillment;
      if (base.method !== "PICKUP") throw new Error("fixture must be a pickup");
      const late = bookingDeps({ now: () => new Date("2026-10-02T01:45:00Z") }); // 9:45 PM EDT on Oct 1
      await expect(submitOrder(late, guest, validBookingInput({ fulfillment: { ...base, date: "2026-10-01" } }))).rejects.toThrow(/from tomorrow onward/);
      await expect(submitOrder(late, guest, validBookingInput({ fulfillment: { ...base, date: "2026-10-02" } }))).resolves.toBeDefined();
    });

    it("judges 'today' by New York's date, not the customer's (#75)", async () => {
      const mailIn = (preferredDate: string) =>
        validBookingInput({ fulfillment: { method: "MAIL_IN", address: mailInAddress, preferredDate } });
      // 12:30 AM Oct 2 in New York = 9:30 PM Oct 1 in California: Oct 1 is past.
      const pastMidnight = bookingDeps({ now: () => new Date("2026-10-02T04:30:00Z") });
      await expect(submitOrder(pastMidnight, guest, mailIn("2026-10-01"))).rejects.toThrow(/from today onward/);
      // 11:30 PM Oct 1 in New York (already Oct 2 in UTC): Oct 1 is still today.
      const lateNight = bookingDeps({ now: () => new Date("2026-10-02T03:30:00Z") });
      await expect(submitOrder(lateNight, guest, mailIn("2026-10-01"))).resolves.toBeDefined();
    });

    it("accepts a nationwide Mail-In order with no preferred date", async () => {
      const input = validBookingInput({ fulfillment: { method: "MAIL_IN", address: mailInAddress, preferredDate: null } });
      const order = await submitOrder(bookingDeps(), guest, input);
      expect(order.fulfillment).toEqual({ method: "MAIL_IN", address: mailInAddress, preferredDate: null });
    });

    it("rejects a malformed zip", async () => {
      const input = validBookingInput({
        fulfillment: { method: "MAIL_IN", address: { ...mailInAddress, zip: "7330" }, preferredDate: null },
      });
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(BookingValidationError);
    });
  });

  describe("contact", () => {
    it.each([
      ["a blank name", { ...ADULT_BIRTH, name: "  ", email: "a@b.co", phone: "2125550142" }],
      ["a malformed email", { ...ADULT_BIRTH, name: "J", email: "not-an-email", phone: "2125550142" }],
      ["a short phone", { ...ADULT_BIRTH, name: "J", email: "a@b.co", phone: "555-0142" }],
        ])("rejects %s", async (_label, contact) => {
      await expect(submitOrder(bookingDeps(), guest, validBookingInput({ contact }))).rejects.toThrow(
        BookingValidationError,
      );
    });
  });

  describe("age check (18+)", () => {
    const withBirth = (birthMonth: number, birthYear: number) =>
      validBookingInput({ contact: { name: "Jordan", email: "customer@example.com", phone: "2125550142", birthMonth, birthYear } });

    it("stores the birth month and year on the Order", async () => {
      const order = await submitOrder(bookingDeps(), guest, withBirth(9, 2008));
      expect([order.birthMonth, order.birthYear]).toEqual([9, 2008]);
    });

    it("refuses someone turning 18 this month, with the guardian message, and writes nothing", async () => {
      const deps = bookingDeps();
      await expect(submitOrder(deps, guest, withBirth(10, 2008))).rejects.toThrow(AGE_REQUIREMENT_MESSAGE);
      await expect(submitOrder(deps, guest, withBirth(1, 2015))).rejects.toThrow(BookingValidationError);
      expect(deps.orders.orders.size).toBe(0);
    });

    it.each([
      ["a month of 0", 0, 1990],
      ["a month of 13", 13, 1990],
      ["a fractional month", 3.5, 1990],
      ["a future year", 3, 2027],
      ["an impossible year", 3, 1800],
    ])("refuses %s", async (_label, month, year) => {
      await expect(submitOrder(bookingDeps(), guest, withBirth(month, year))).rejects.toThrow("Choose your birth month and year.");
    });

    it("refuses a request that left the birth month and year out", async () => {
      const input = validBookingInput();
      input.contact = { name: "Jordan", email: "customer@example.com", phone: "2125550142" } as typeof input.contact;
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow(BookingValidationError);
    });
  });

  describe("notification and idempotency", () => {
    it("emails the customer their reference, Deposit and Zelle instructions", async () => {
      const deps = bookingDeps();
      const order = await submitOrder(deps, guest, validBookingInput());

      expect(deps.notifications.sent).toHaveLength(1);
      const email = deps.notifications.sent[0]!;
      expect(email.to).toBe("customer@example.com");
      expect(email.subject).toContain(orderNumber(order.number));
      expect(email.subject).toMatch(/ATU-\d{4}/);
      // A $30 Standard Clean + a $15 Manhattan pickup & return fee: $45 total, $22 deposit (rounded down).
      expect(email.body).toContain("Deposit due: $22.50");
      expect(email.body).toContain("pay@restoredbydj.com");
    });

    it("says instructions will follow when no Zelle recipient is configured", async () => {
      const deps = bookingDeps({ paymentInstructions: { zelle: null } });
      await submitOrder(deps, guest, validBookingInput());
      expect(deps.notifications.sent[0]?.body).toContain("We'll email you how to pay");
    });

    it("returns the same order and sends no second email for a retried submission key", async () => {
      const deps = bookingDeps();
      const input = validBookingInput({ submissionKey: "3c1f0e2a-7d4b-4a8e-9f6c-1b2d3e4f5a6b" });
      const first = await submitOrder(deps, guest, input);
      const retry = await submitOrder(deps, guest, input);

      expect(retry.id).toBe(first.id);
      expect(deps.orders.orders.size).toBe(1);
      expect(deps.notifications.sent).toHaveLength(1);
    });

    it("refuses a reused submission key whose booking details changed, naming the booking received (#76)", async () => {
      const deps = bookingDeps();
      const key = "5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b";
      const first = await submitOrder(deps, guest, validBookingInput({ submissionKey: key }));

      const edited = validBookingInput({ submissionKey: key, rush: true });
      const attempt = submitOrder(deps, guest, edited);
      await expect(attempt).rejects.toThrow(SubmissionConflictError);
      await expect(attempt).rejects.toMatchObject({ reference: orderNumber(first.number) });
      expect(deps.orders.orders.size).toBe(1);
    });

    it("sends the pending confirmation before refusing an edited retry, since the 409 says to check email", async () => {
      const deps = bookingDeps();
      const key = "7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e";
      deps.notifications.failing = true;
      await expect(submitOrder(deps, guest, validBookingInput({ submissionKey: key }))).rejects.toThrow(/email provider/);
      expect(deps.notifications.sent).toHaveLength(0);

      deps.notifications.failing = false;
      const edited = (phone: string) =>
        submitOrder(deps, guest, validBookingInput({ submissionKey: key, contact: { ...ADULT_BIRTH, name: "Jordan", email: "customer@example.com", phone } }));
      for (const phone of ["2125550100", "2125550101", "2125550102"]) {
        await expect(edited(phone)).rejects.toThrow(SubmissionConflictError);
      }
      expect(deps.notifications.sent).toHaveLength(1); // sent once, on the first edited retry
      await expect(edited("2125550103")).rejects.toMatchObject({ existing: { id: [...deps.orders.orders.keys()][0] } });
    });

    it("does the same when a concurrent request with the key won the race", async () => {
      const deps = bookingDeps();
      const key = "8c9d0e1f-2a3b-4c4d-9e5f-6a7b8c9d0e1f";
      deps.notifications.failing = true;
      await submitOrder(deps, guest, validBookingInput({ submissionKey: key })).catch(() => undefined);
      deps.notifications.failing = false;
      // The up-front lookup misses (the other request hadn't committed yet); create() then finds it.
      const lookup = deps.orders.findBySubmissionKey.bind(deps.orders);
      let lookups = 0;
      deps.orders.findBySubmissionKey = async (k) => (++lookups === 1 ? null : lookup(k));
      await expect(submitOrder(deps, guest, validBookingInput({ submissionKey: key, rush: true }))).rejects.toThrow(
        SubmissionConflictError,
      );
      expect(deps.notifications.sent).toHaveLength(1);
    });

    it("returns the Order for an identical retry even after its pickup date has passed (#76)", async () => {
      const deps = bookingDeps();
      const key = "6f7a8b9c-0d1e-4f2a-9b3c-4d5e6f7a8b9c";
      const input = validBookingInput({ submissionKey: key }); // pickup Oct 3
      const first = await submitOrder(deps, guest, input);

      const weekLater = { ...deps, now: () => new Date("2026-10-08T15:00:00Z") };
      const retry = await submitOrder(weekLater, guest, input);
      expect(retry.id).toBe(first.id);
    });

    it("sends the email on retry when the first send failed after the order was created", async () => {
      const deps = bookingDeps();
      const input = validBookingInput({ submissionKey: "7a2e9c41-5b3d-4f6a-8e1c-2d4b6f8a0c3e" });

      deps.notifications.failing = true;
      await expect(submitOrder(deps, guest, input)).rejects.toThrow("email provider unavailable");
      expect(deps.orders.orders.size).toBe(1);
      expect([...deps.orders.orders.values()][0]?.confirmationEmailSentAt).toBeNull();

      deps.notifications.failing = false;
      const retry = await submitOrder(deps, guest, input);
      expect(deps.orders.orders.size).toBe(1);
      expect(deps.notifications.sent).toHaveLength(1);
      expect(retry.confirmationEmailSentAt).toEqual(FIXED_NOW);

      await submitOrder(deps, guest, input);
      expect(deps.notifications.sent).toHaveLength(1);
    });
  });

  describe("Bundles (three pairs, one Order)", () => {
    it("books three Items, each Premium Clean, recording the Bundle and keeping the pairs in order", async () => {
      const input = validBundleInput("fresh-three");
      input.items = input.items.map((pair, i) => ({ ...pair, brand: `Pair ${i + 1}` }));
      const order = await submitOrder(bookingDeps(), guest, input);

      expect(order.bundleId).toBe("fresh-three");
      expect(order.items.map((item) => item.brand)).toEqual(["Pair 1", "Pair 2", "Pair 3"]);
      expect(order.items.every((item) => item.serviceIds.join() === "premium")).toBe(true);
      expect(order.items.map((item) => item.estimate.cents)).toEqual([4500, 4500, 4500]);
      expect(order.estimate.cents).toBe(13500);
      expect(order.estimateIsMinimum).toBe(false);
      expect(order.deposit.cents).toBe(6750);
    });

    describe("Start of Fall Special", () => {
      it("books 3 boots for $120 flat, each pair a Standard Clean, with add-ons on top", async () => {
        const input = validBundleInput("fall-boots");
        input.items = input.items.map((pair, i) => ({ ...pair, serviceIds: i === 1 ? ["laces"] : [] }));
        const order = await submitOrder(bookingDeps(), guest, input);
        expect(order.items.map((item) => item.serviceIds)).toEqual([["standard"], ["standard", "laces"], ["standard"]]);
        expect(order.items.map((item) => item.estimate.cents)).toEqual([4000, 5500, 4000]);
        expect(order.estimate.cents).toBe(12000 + 1500);
        expect(order.deposit.cents).toBe(6750);
      });

      it("has a $60 deposit on the bare $120", async () => {
        const order = await submitOrder(bookingDeps(), guest, validBundleInput("fall-boots"));
        expect(order.items.map((item) => item.estimate.cents)).toEqual([4000, 4000, 4000]);
        expect(order.deposit.cents).toBe(6000);
      });

      it("is accepted before its end date and rejected after", async () => {
        const at = (iso: string) => bookingDeps({ now: () => new Date(iso) });
        const mailIn = (id: string) =>
          validBundleInput(id, { fulfillment: { method: "MAIL_IN", address: mailInAddress, preferredDate: null } });
        await expect(submitOrder(at("2026-12-22T04:59:00Z"), guest, mailIn("fall-boots"))).resolves.toBeDefined();
        await expect(submitOrder(at("2026-12-22T05:00:00Z"), guest, mailIn("fall-boots"))).rejects.toThrow(
          "This promotion has ended.",
        );
      });

      it("leaves the standing Bundles bookable after that date", async () => {
        const late = bookingDeps({ now: () => new Date("2027-01-05T15:00:00Z") });
        const input = validBundleInput("fresh-three", { fulfillment: { method: "MAIL_IN", address: mailInAddress, preferredDate: null } });
        await expect(submitOrder(late, guest, input)).resolves.toBeDefined();
      });
    });

    it("splits a price that doesn't divide by three with the leftover cent on the first pair", async () => {
      const order = await submitOrder(bookingDeps(), guest, validBundleInput("collectors-triple"));
      expect(order.items.map((item) => item.estimate.cents)).toEqual([8834, 8833, 8833]);
      expect(order.estimate.cents).toBe(26500);
      expect(order.deposit.cents).toBe(13250);
    });

    it("waives the Suede Fee and adds Rush once", async () => {
      const input = validBundleInput("collectors-triple", { rush: true });
      input.items = input.items.map((pair) => ({ ...pair, material: "Suede" }));
      const order = await submitOrder(bookingDeps(), guest, input);
      expect(order.estimate.cents).toBe(26500 + 2000);
    });

    it("gives each pair its own Add-ons on top of its share of the Bundle", async () => {
      const input = validBundleInput("fresh-three");
      input.items = input.items.map((pair, i) => ({ ...pair, serviceIds: [[], ["laces"], ["deodorizing", "waterproofing"]][i]! }));
      const order = await submitOrder(bookingDeps(), guest, input);
      expect(order.items.map((item) => item.serviceIds)).toEqual([
        ["premium"],
        ["premium", "laces"],
        ["premium", "deodorizing", "waterproofing"],
      ]);
      expect(order.items.map((item) => item.estimate.cents)).toEqual([4500, 6000, 6000]);
      expect(order.estimate.cents).toBe(13500 + 1500 + 1000 + 500);
      expect(order.deposit.cents).toBe(8250);
    });

    it("keeps each pair's photos with that pair, each as its own verified copy", async () => {
      const order = await submitOrder(bookingDeps(), guest, validBundleInput());
      const keys = order.items.map((item) => item.photoKeys);
      expect(keys.every((pairKeys) => pairKeys.length === 1 && pairKeys[0]!.startsWith("photos/"))).toBe(true);
      expect(new Set(keys.flat()).size).toBe(3);
    });

    it("names the Bundle and all the pairs in the confirmation email", async () => {
      const deps = bookingDeps();
      await submitOrder(deps, guest, validBundleInput("fresh-three"));
      expect(deps.notifications.sent[0]!.body).toContain("The Fresh Three");
      expect(deps.notifications.sent[0]!.body).toContain("your 3 pairs");
    });

    it.each([
      ["two pairs", () => validBundleInput("fresh-three", { items: [validPair({ serviceIds: [] }, 0), validPair({ serviceIds: [] }, 1)] })],
      ["an unknown Bundle", () => validBundleInput("mystery")],
      ["Services other than Add-ons chosen per pair", () => validBundleInput("fresh-three", { items: [0, 1, 2].map((i) => validPair({}, i)) })],
      ["the same photo on two pairs", () => validBundleInput("fresh-three", { items: [0, 0, 1].map((i) => validPair({ serviceIds: [] }, i)) })],
      ["three pairs without a Bundle", () => validBookingInput({ items: [0, 1, 2].map((i) => validPair({}, i)) })],
    ])("rejects %s", async (_label, input) => {
      await expect(submitOrder(bookingDeps(), guest, input())).rejects.toThrow(BookingValidationError);
    });

    it("says which pair is missing its photos", async () => {
      const input = validBundleInput();
      input.items = [input.items[0]!, { ...input.items[1]!, photoKeys: [] }, input.items[2]!];
      await expect(submitOrder(bookingDeps(), guest, input)).rejects.toThrow("Add at least one photo of pair 2.");
    });
  });

  describe("Bundle review fixes (#85)", () => {
    it("gives each Bundle Item its own services array, never the catalog constant", async () => {
      const order = await submitOrder(bookingDeps(), guest, validBundleInput("fresh-three"));
      const [a, b, c] = order.items.map((item) => item.serviceIds);
      expect(a).toEqual(["premium"]);
      expect(a).not.toBe(b);
      expect(b).not.toBe(c);
      expect(a).not.toBe(DEFAULT_CATALOG.bundles.find((bundle) => bundle.id === "fresh-three")!.pairServiceIds);
    });

    it("never has more than 10 storage calls in flight for a 30-photo Bundle", async () => {
      const deps = bookingDeps();
      const keys = Array.from({ length: 30 }, (_, i) => `bookings/5a4f3c2d-1e0f-4a8b-9c7d-6e5f4a3b2c1d/${i}.jpg`);
      for (const key of keys) deps.storage.put(key);
      let inFlight = 0;
      let peak = 0;
      const track = <T>(call: () => Promise<T>) => async () => {
        inFlight += 1;
        peak = Math.max(peak, inFlight);
        await new Promise((r) => setTimeout(r, 1));
        try {
          return await call();
        } finally {
          inFlight -= 1;
        }
      };
      const { copy, inspect } = deps.storage;
      deps.storage.copy = (from, to) => track(() => copy.call(deps.storage, from, to))();
      deps.storage.inspect = (key) => track(() => inspect.call(deps.storage, key))();

      const input = validBundleInput("fresh-three");
      input.items = input.items.map((item, pair) => ({ ...item, photoKeys: keys.slice(pair * 10, pair * 10 + 10) }));
      const order = await submitOrder(deps, guest, input);

      expect(order.items.flatMap((item) => item.photoKeys)).toHaveLength(30);
      expect(peak).toBeLessThanOrEqual(10);
    });

    it("words the pairs the same way everywhere", () => {
      expect(pairsPhrase(1)).toBe("your pair");
      expect(pairsPhrase(3)).toBe("your 3 pairs");
    });
  });

  describe("new-booking alerts", () => {
    const INBOX = "shop@example.com";

    it("writes a NEW_BOOKING notification for every admin, with no address, phone or email", async () => {
      const deps = bookingDeps({ ownerInbox: INBOX });
      const order = await submitOrder(deps, guest, validBookingInput({ items: [validPair({ serviceIds: ["standard", "laces"] })] }));
      expect(deps.orders.notifications).toHaveLength(1);
      const note = deps.orders.notifications[0]!;
      expect(note).toMatchObject({
        kind: "NEW_BOOKING",
        recipientAccountId: null,
        orderId: order.id,
        title: `New booking ${orderNumber(order.number)}`,
        body: "Jordan · Standard Clean, Lace Replacement · Pickup & Return 2026-10-03",
      });
      for (const pii of ["123 Main", "555", "customer@example.com", "Smith"]) expect(`${note.title} ${note.body}`).not.toContain(pii);
    });

    it("says Mail-In for a mail-in booking", async () => {
      const deps = bookingDeps();
      await submitOrder(deps, guest, validBookingInput({ fulfillment: { method: "MAIL_IN", address: mailInAddress, preferredDate: null } }));
      expect(deps.orders.notifications[0]?.body).toBe("Jordan · Standard Clean · Mail-In");
    });

    it("emails the shop inbox once, without the customer's address, phone or email", async () => {
      const deps = bookingDeps({ ownerInbox: INBOX });
      const order = await submitOrder(deps, guest, validBookingInput());
      const owner = deps.notifications.sent.filter((m) => m.to === INBOX);
      expect(owner).toHaveLength(1);
      expect(owner[0]!.subject).toBe(`New booking ${orderNumber(order.number)}`);
      expect(owner[0]!.body).toContain(`/admin?order=${order.id}`);
      expect(owner[0]!.body).toContain("Jordan");
      for (const pii of ["123 Main", "555", "customer@example.com", "Smith"]) expect(owner[0]!.body).not.toContain(pii);
    });

    it("creates no second notification and sends no second owner email on a replay", async () => {
      const deps = bookingDeps({ ownerInbox: INBOX });
      const input = validBookingInput({ submissionKey: "9d8c7b6a-5e4f-4a3b-8c2d-1e0f9a8b7c6d" });
      await submitOrder(deps, guest, input);
      await submitOrder(deps, guest, input);
      expect(deps.orders.notifications).toHaveLength(1);
      expect(deps.notifications.sent.filter((m) => m.to === INBOX)).toHaveLength(1);
    });

    it("books anyway when the owner email fails", async () => {
      const deps = bookingDeps({ ownerInbox: INBOX });
      const real = deps.notifications.sendEmail.bind(deps.notifications);
      deps.notifications.sendEmail = async (message) => {
        if (message.to === INBOX) throw new Error("provider down for owner@example.com");
        return real(message);
      };
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const order = await submitOrder(deps, guest, validBookingInput());
      expect(order.items).toHaveLength(1);
      expect(deps.orders.notifications).toHaveLength(1);
      expect(deps.notifications.sent.map((m) => m.to)).toEqual(["customer@example.com"]);
      expect(log.mock.calls.join(" ")).not.toContain("owner@example.com");
      log.mockRestore();
    });

    it("sends no owner email when the inbox isn't configured", async () => {
      const deps = bookingDeps({ ownerInbox: null });
      await submitOrder(deps, guest, validBookingInput());
      expect(deps.notifications.sent.map((m) => m.to)).toEqual(["customer@example.com"]);
      expect(deps.orders.notifications).toHaveLength(1);
    });
  });

  describe("the catalog and Settings come from the database (ADR-0016)", () => {
    const withCatalog = (change: (catalog: typeof DEFAULT_CATALOG) => typeof DEFAULT_CATALOG) => bookingDeps({ catalog: { load: async () => change(DEFAULT_CATALOG) } });
    const withSettings = (change: (settings: typeof DEFAULT_SITE_SETTINGS) => typeof DEFAULT_SITE_SETTINGS) =>
      bookingDeps({ settings: { load: async () => change(DEFAULT_SITE_SETTINGS) } });
    const mailIn = { method: "MAIL_IN" as const, address: mailInAddress, preferredDate: null };

    it("prices from the loaded catalog, not from the code defaults", async () => {
      const deps = withCatalog((c) => ({ ...c, services: c.services.map((service) => (service.id === "standard" ? { ...service, baseCents: 3600 } : service)) }));
      const order = await submitOrder(deps, guest, validBookingInput());
      expect(order.items[0]?.estimate.cents).toBe(3600);
    });

    it("charges the largest Suede Fee among the pair's Services, once", async () => {
      const deps = withCatalog((c) => ({
        ...c,
        services: c.services.map((service) => (service.id === "standard" ? { ...service, suedeFeeCents: 1500 } : service.id === "painting" ? { ...service, suedeFeeCents: 2500 } : service)),
      }));
      const order = await submitOrder(deps, guest, validBookingInput({ items: [validPair({ material: "Suede", serviceIds: ["standard", "painting"] })] }));
      expect(order.items[0]?.estimate.cents).toBe(3000 + 4000 + 2500);
    });

    it("refuses an inactive Service, and one that no longer exists", async () => {
      const deps = withCatalog((c) => ({ ...c, services: c.services.map((service) => (service.id === "standard" ? { ...service, active: false } : service)) }));
      await expect(submitOrder(deps, guest, validBookingInput())).rejects.toThrow("Standard Clean isn't available any more.");
      await expect(submitOrder(bookingDeps(), guest, validBookingInput({ items: [validPair({ serviceIds: ["nope"] })] }))).rejects.toThrow("Unknown service: nope");
    });

    it("refuses an inactive Add-on on a Bundle pair, and an inactive Bundle", async () => {
      const noLaces = withCatalog((c) => ({ ...c, services: c.services.map((service) => (service.id === "laces" ? { ...service, active: false } : service)) }));
      const input = validBundleInput("fresh-three", { fulfillment: mailIn });
      input.items[0] = { ...input.items[0]!, serviceIds: ["laces"] };
      await expect(submitOrder(noLaces, guest, input)).rejects.toThrow("Lace Replacement isn't available any more.");

      const noRevival = withCatalog((c) => ({ ...c, bundles: c.bundles.map((bundle) => (bundle.id === "fresh-three" ? { ...bundle, active: false } : bundle)) }));
      await expect(submitOrder(noRevival, guest, validBundleInput("fresh-three", { fulfillment: mailIn }))).rejects.toThrow("The Fresh Three isn't available any more.");
    });

    it("gives a Bundle's pairs the Services the database says it has", async () => {
      const deps = withCatalog((c) => ({ ...c, bundles: c.bundles.map((bundle) => (bundle.id === "fresh-three" ? { ...bundle, pairServiceIds: ["standard"] } : bundle)) }));
      const order = await submitOrder(deps, guest, validBundleInput("fresh-three", { fulfillment: mailIn }));
      expect(order.items.map((item) => item.serviceIds)).toEqual([["standard"], ["standard"], ["standard"]]);
    });

    it("refuses a Fulfillment Method Settings has switched off", async () => {
      const noDropOff = withSettings((settings) => ({ ...settings, allowLocalDropOff: false }));
      await expect(submitOrder(noDropOff, guest, validBookingInput())).rejects.toThrow("Pickup & Return isn't available right now. Choose Local Meetup or Mail-In instead.");
      await expect(submitOrder(noDropOff, guest, validBookingInput({ fulfillment: mailIn }))).resolves.toBeDefined();

      const noMailIn = withSettings((settings) => ({ ...settings, allowMailIn: false }));
      await expect(submitOrder(noMailIn, guest, validBookingInput({ fulfillment: mailIn }))).rejects.toThrow("Mail-In isn't available right now. Choose Pickup & Return or Local Meetup instead.");

      const neither = withSettings((settings) => ({ ...settings, allowLocalDropOff: false, allowLocalMeetup: false, allowMailIn: false }));
      await expect(submitOrder(neither, guest, validBookingInput())).rejects.toThrow(FulfillmentMethodUnavailableError);
      await expect(submitOrder(neither, guest, validBookingInput({ fulfillment: mailIn }))).rejects.toThrow("We're not taking online bookings right now.");
    });

    // 2026-10-03 is a Saturday (weekday 6).
    const hoursOnSaturday = (row: Partial<(typeof DEFAULT_SITE_SETTINGS.hours)[number]>) =>
      withSettings((settings) => ({ ...settings, hours: settings.hours.map((h) => (h.weekday === 6 ? { ...h, ...row } : h)) }));

    it("refuses a slot outside that weekday's hours", async () => {
      const deps = hoursOnSaturday({ opensAt: 9 * 60, closesAt: 16 * 60 });
      await expect(submitOrder(deps, guest, validBookingInput())).rejects.toThrow(SlotOutsideHoursError);
      await expect(submitOrder(deps, guest, validBookingInput())).rejects.toThrow("Choose a collection time from 9:00 AM – 4:00 PM.");
      const address = { line1: "123 Main St", line2: null, city: "New York", state: "NY", zip: "10001" };
      const inside = validBookingInput({ fulfillment: { method: "PICKUP", address, date: "2026-10-03", slot: "9:00 AM – 9:30 AM", accessNotes: null } });
      await expect(submitOrder(deps, guest, inside)).resolves.toBeDefined();
    });

    it("refuses a collection on a closed day, but not a Mail-In preferred date", async () => {
      const deps = hoursOnSaturday({ isOpen: false });
      await expect(submitOrder(deps, guest, validBookingInput())).rejects.toThrow("We're closed for collections on that day. Choose another date.");
      const closedMailIn = validBookingInput({ fulfillment: { ...mailIn, preferredDate: "2026-10-03" } });
      await expect(submitOrder(deps, guest, closedMailIn)).resolves.toBeDefined();
    });
  });

  describe("handoff methods and fees (ADR-0018)", () => {
    const pickupAt = (state: string, zip: string, extra: { accessNotes?: string | null; date?: string } = {}) =>
      ({
        method: "PICKUP" as const,
        address: { line1: "9 Court St", line2: null, city: "Somewhere", state, zip },
        date: extra.date ?? "2026-10-03",
        slot: "4:30 PM – 5:00 PM",
        accessNotes: extra.accessNotes ?? null,
      });
    const meetup = (overrides: { date?: string; slot?: string } = {}) => ({ method: "MEETUP" as const, date: "2026-10-03", slot: "4:30 PM – 5:00 PM", ...overrides });
    const mailIn = { method: "MAIL_IN" as const, address: mailInAddress, preferredDate: null };
    // premium $50 + oxidation $25 + laces $15 = $90: under the free threshold.
    const ninetyDollars = [validPair({ serviceIds: ["premium", "oxidation", "laces"] })];

    it.each([
      ["Queens", "NY", "11373", 1000, "QUEENS_BROOKLYN"],
      ["Brooklyn", "NY", "11201", 1000, "QUEENS_BROOKLYN"],
      ["Manhattan", "NY", "10001", 1500, "MANHATTAN_BRONX_SI"],
      ["Staten Island", "NY", "10301", 1500, "MANHATTAN_BRONX_SI"],
      ["Great Neck (Nassau, not Queens)", "NY", "11021", 2500, "OUTSIDE_NYC"],
      ["New Jersey", "NJ", "07030", 2500, "OUTSIDE_NYC"],
      ["Connecticut", "CT", "06830", 2500, "OUTSIDE_NYC"],
    ])("prices a %s pickup under $100 at its zone fee, inside the estimate and Deposit", async (_label, state, zip, fee, zone) => {
      const order = await submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt(state, zip) }));
      expect(order.handoffFee.cents).toBe(fee);
      expect(order.handoffZone).toBe(zone);
      expect(order.estimate.cents).toBe(3000 + fee);
      expect(order.deposit.cents).toBe(Math.floor((3000 + fee) / 2));
    });

    it("waives a Queens/Brooklyn/Manhattan pickup fee at $100 of services and add-ons, but never one Outside NYC", async () => {
      const bundle = (fulfillment: ReturnType<typeof pickupAt>) => validBundleInput("fresh-three", { fulfillment });
      const queens = await submitOrder(bookingDeps(), guest, bundle(pickupAt("NY", "11373")));
      expect(queens.handoffFee.cents).toBe(0);
      expect(queens.handoffZone).toBe("QUEENS_BROOKLYN"); // the zone is kept even when the fee is waived
      expect(queens.estimate.cents).toBe(13500);
      const jersey = await submitOrder(bookingDeps(), guest, bundle(pickupAt("NJ", "07030")));
      expect(jersey.handoffFee.cents).toBe(2500);
      expect(jersey.estimate.cents).toBe(13500 + 2500);
    });

    it("measures the $100 threshold before Rush and the fee", async () => {
      // $90 of services + $20 Rush is $110, but the subtotal is $90, so the Queens fee still applies.
      const order = await submitOrder(bookingDeps(), guest, validBookingInput({ rush: true, items: ninetyDollars, fulfillment: pickupAt("NY", "11373") }));
      expect(order.handoffFee.cents).toBe(1000);
      expect(order.estimate.cents).toBe(9000 + 2000 + 1000);
      // Add-ons count: one more $15 add-on from $90 reaches the threshold.
      const more = [validPair({ serviceIds: ["premium", "oxidation", "laces", "deodorizing"] })];
      const waived = await submitOrder(bookingDeps(), guest, validBookingInput({ items: more, fulfillment: pickupAt("NY", "11373") }));
      expect(waived.handoffFee.cents).toBe(0);
      expect(waived.estimate.cents).toBe(10000);
    });

    it("charges Mail-In return shipping under $100 and waives it from $100", async () => {
      const small = await submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: mailIn }));
      expect(small.handoffFee.cents).toBe(1500);
      expect(small.handoffZone).toBeNull();
      expect(small.estimate.cents).toBe(4500);
      const big = await submitOrder(bookingDeps(), guest, validBundleInput("fresh-three", { fulfillment: mailIn }));
      expect(big.handoffFee.cents).toBe(0);
      expect(big.estimate.cents).toBe(13500);
    });

    it("ignores any fee the client sends: the server recomputes it", async () => {
      const input = { ...validBookingInput({ fulfillment: pickupAt("NY", "11373") }), handoffFeeCents: 0, handoffFee: 0 } as ReturnType<typeof validBookingInput>;
      const order = await submitOrder(bookingDeps(), guest, input);
      expect(order.handoffFee.cents).toBe(1000);
    });

    describe("Local Meetup", () => {
      it("books with no address and no fee, and puts a Collection on the Calendar", async () => {
        const deps = bookingDeps();
        const order = await submitOrder(deps, guest, validBookingInput({ fulfillment: meetup() }));
        expect(order.fulfillment).toEqual({ method: "MEETUP", date: "2026-10-03", slot: "4:30 PM – 5:00 PM" });
        expect(order.handoffFee.cents).toBe(0);
        expect(order.handoffZone).toBeNull();
        expect(order.estimate.cents).toBe(3000);
        expect(order.deposit.cents).toBe(1500);
        const stored = await deps.orders.findById(order.id);
        expect(stored?.appointments).toHaveLength(1);
        expect(stored?.appointments[0]).toMatchObject({ kind: "COLLECTION", status: "SCHEDULED", startsAt: new Date("2026-10-03T20:30:00Z"), endsAt: new Date("2026-10-03T21:00:00Z") });
      });

      it("tells the customer the meetup spot and a map link, with no fee line", async () => {
        const deps = bookingDeps();
        await submitOrder(deps, guest, validBookingInput({ fulfillment: meetup() }));
        const body = deps.notifications.sent[0]!.body;
        expect(body).toContain("Local Meetup");
        expect(body).toContain("90-15 Queens Blvd, Elmhurst, NY 11373");
        expect(body).toContain("2026-10-03, 4:30 PM – 5:00 PM");
        expect(body).toContain("https://www.google.com/maps/search/?api=1&query=90-15+Queens+Blvd+Elmhurst+NY+11373");
        expect(body).not.toMatch(/Return shipping|Pickup & return/);
        expect(body).not.toContain("Pickup & Return");
      });

      it("is refused when Settings has Local Meetup off", async () => {
        const off = bookingDeps({ settings: { load: async () => ({ ...DEFAULT_SITE_SETTINGS, allowLocalMeetup: false }) } });
        await expect(submitOrder(off, guest, validBookingInput({ fulfillment: meetup() }))).rejects.toThrow(
          "Local Meetup isn't available right now. Choose Pickup & Return or Mail-In instead.",
        );
        await expect(submitOrder(off, guest, validBookingInput({ fulfillment: meetup() }))).rejects.toThrow(FulfillmentMethodUnavailableError);
      });

      it("needs a date from tomorrow and a slot within that day's operating hours", async () => {
        const deps = bookingDeps();
        await expect(submitOrder(deps, guest, validBookingInput({ fulfillment: meetup({ date: "2026-10-01" }) }))).rejects.toThrow("Choose a collection date from tomorrow onward.");
        await expect(submitOrder(deps, guest, validBookingInput({ fulfillment: meetup({ date: "2026-02-30" }) }))).rejects.toThrow(BookingValidationError);
        await expect(submitOrder(deps, guest, validBookingInput({ fulfillment: meetup({ slot: "7:30 AM – 8:00 AM" }) }))).rejects.toThrow(SlotOutsideHoursError);
        await expect(submitOrder(deps, guest, validBookingInput({ fulfillment: meetup({ date: "2026-10-02" }) }))).resolves.toBeDefined();
      });
    });

    describe("Pickup rules", () => {
      it("refuses a state outside NY, NJ and CT, and a NY address without a 5-digit zip", async () => {
        await expect(submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("PA", "19103") }))).rejects.toThrow(/only available in NY, NJ and CT/);
        await expect(submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("NY", "1137") }))).rejects.toThrow("Enter a valid 5-digit zip code.");
      });

      it("keeps trimmed access notes, and treats blank ones as none", async () => {
        const notes = await submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("NY", "11373", { accessNotes: "  Gate code 1234  " }) }));
        expect(notes.accessNotes).toBe("Gate code 1234");
        expect(notes.fulfillment).toMatchObject({ method: "PICKUP", accessNotes: "Gate code 1234" });
        const blank = await submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("NY", "11373", { accessNotes: "   " }) }));
        expect(blank.accessNotes).toBeNull();
      });

      it("allows 500 characters of access notes and refuses 501", async () => {
        await expect(submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("NY", "11373", { accessNotes: "x".repeat(500) }) }))).resolves.toBeDefined();
        await expect(submitOrder(bookingDeps(), guest, validBookingInput({ fulfillment: pickupAt("NY", "11373", { accessNotes: "x".repeat(501) }) }))).rejects.toThrow(
          "Keep the access notes under 500 characters.",
        );
      });
    });

    describe("phone number", () => {
      const withPhone = (phone: string) => validBookingInput({ contact: { name: "Jordan", email: "customer@example.com", phone, ...ADULT_BIRTH } });
      it("needs 10 digits, allowing formatting and a leading 1", async () => {
        await expect(submitOrder(bookingDeps(), guest, withPhone("(212) 555-0142"))).resolves.toBeDefined();
        await expect(submitOrder(bookingDeps(), guest, withPhone("+1 212 555 0142"))).resolves.toBeDefined();
        await expect(submitOrder(bookingDeps(), guest, withPhone("212555014"))).rejects.toThrow("Enter a valid 10-digit US phone number.");
        await expect(submitOrder(bookingDeps(), guest, withPhone("22125550142"))).rejects.toThrow("Enter a valid 10-digit US phone number.");
      });
    });

    describe("confirmation email fee line", () => {
      const body = async (input: ReturnType<typeof validBookingInput>) => {
        const deps = bookingDeps();
        await submitOrder(deps, guest, input);
        return deps.notifications.sent[0]!.body;
      };
      it("names a Pickup fee, a waived one and Mail-In return shipping", async () => {
        expect(await body(validBookingInput({ fulfillment: pickupAt("NY", "11373") }))).toContain("Pickup & return: $10 (included in the total)");
        expect(await body(validBundleInput("fresh-three", { fulfillment: pickupAt("NY", "11373") }))).toContain("Pickup & return: FREE (orders $100+)");
        expect(await body(validBookingInput({ fulfillment: mailIn }))).toContain("Return shipping: $15 (included in the total)");
        expect(await body(validBundleInput("fresh-three", { fulfillment: mailIn }))).toContain("Return shipping: FREE (orders $100+)");
      });
    });

    it("names a Meetup in the owner's alert without an address", async () => {
      const deps = bookingDeps();
      await submitOrder(deps, guest, validBookingInput({ fulfillment: meetup() }));
      const alert = deps.orders.notifications.find((n) => n.kind === "NEW_BOOKING");
      expect(alert?.body).toContain("Local Meetup 2026-10-03");
    });
  });
});
