-- ADR-0018: Local Meetup, and the Handoff Fee. A Meetup has no address, so the
-- Order's address columns become nullable; pickupDate/pickupSlot hold the
-- Meetup's date and slot too.
--
-- ADD VALUE inside the migration's transaction is fine on Postgres 12+ (the
-- repo's CI runs 16) as long as the new value isn't used in the same
-- transaction, and nothing below uses 'MEETUP'. An earlier migration
-- (admin_screens_complete) does the same for PaymentMethod.
ALTER TYPE "FulfillmentMethod" ADD VALUE 'MEETUP';

ALTER TABLE "orders" ALTER COLUMN "addressLine1" DROP NOT NULL;
ALTER TABLE "orders" ALTER COLUMN "city" DROP NOT NULL;
ALTER TABLE "orders" ALTER COLUMN "state" DROP NOT NULL;
ALTER TABLE "orders" ALTER COLUMN "zip" DROP NOT NULL;

ALTER TABLE "orders" ADD COLUMN "handoffFeeCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "orders" ADD COLUMN "handoffZone" TEXT;
ALTER TABLE "orders" ADD COLUMN "accessNotes" TEXT;

ALTER TABLE "business_settings" ADD COLUMN "allowLocalMeetup" BOOLEAN NOT NULL DEFAULT true;
