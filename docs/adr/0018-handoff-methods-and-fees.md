# 0018. Handoff methods and fees

## Status
Accepted. Amends ADR-0010.

## Context
The client's feedback of 2026-12-01 (`docs/plans/feeback_12_1_26.MD`, sections 1 and 2) asks for three ways to hand sneakers over, a fee for DJ's travel and for return shipping, and a free tier for orders of $100 or more. Until now an Order had two Fulfillment Methods, Local Drop-Off (code `PICKUP`) and Mail-In, no fee, and a required customer address.

## Decision
- **Three methods, and the pair comes back the way it was handed off.** `PICKUP` (DJ collects and returns it at the customer's address, NY/NJ/CT), `MEETUP` (**Local Meetup**: the customer meets DJ at his spot, 90-15 Queens Blvd, Elmhurst NY 11373, so no customer address) and `MAIL_IN`. A Meetup creates the same COLLECTION Appointment as Pickup, so Today's Schedule and the Calendar show it, and its Return is booked the same way. `pickupDate`/`pickupSlot` hold the Meetup's date and slot too, and the Order's address columns are nullable. Meetup times are the operating hours until DJ says when he's actually free.
- **The Handoff Fee is an Order-level charge like Rush.** It sits inside the estimate, the Deposit (50%) and the quoted total, so the Balance follows (`estimateOrder`, `quotedTotal`). It is stored as `Order.handoffFeeCents` with the zone it was priced in (`handoffZone`), and `submitOrder` recomputes it from the address and the pairs' subtotal: a client-sent figure is ignored.
- **Fee rules are code constants in one pure module**, `orders/handoff-fees.ts`, shared by the booking UI and the server. Meetup is free. Pickup is $10 in Queens/Brooklyn, $15 in Manhattan/Bronx/Staten Island, $25 elsewhere (NJ, CT, the rest of NY); Mail-In return shipping is $15. Orders of $100 or more (services plus add-ons, a Bundle's price for a Bundle, before the fee and Rush) get a free NYC pickup & return and free return shipping; Outside NYC pickup always pays. Making the amounts editable in admin Settings is a follow-up.
- **ZIP correction: "110" is not Queens.** The client's list names the prefixes 110, 111, 112, 113, 114 and 116 as Queens/Brooklyn. 110xx is mostly Nassau County (Great Neck, Floral Park, Garden City); only 11004 and 11005 are in Queens. The module treats 111, 112, 113, 114, 116, 11004 and 11005 as Queens/Brooklyn and everything else in NY outside 100-104 as Outside NYC. 115xx (Valley Stream, Westbury) is Nassau too.
- **Date and phone rules.** A Pickup or Meetup can't be booked for today: the earliest date is tomorrow, shop time. This retires the two-hour same-day notice. A Mail-In preferred date is still from today. The contact phone must be 10 digits (a leading 1 is allowed), as the booking already required.
- **A Local Meetup switch** (`BusinessSettings.allowLocalMeetup`) sits next to the Local Drop-Off and Mail-In switches in admin Settings.

## Consequences
- ADR-0010 still holds that the app generates no shipping label; the Mail-In return fee is a charge, not a label.
- Customer-facing names: Meetup is "Local Meetup". Local Drop-Off is renamed "Pickup & Return" in a later PR of this plan; the fee wording ("pickup & return") lives only in `handoff-fees.ts` until then, and `copy-rules.test.ts` skips that file.
- Admin Order detail, the Orders list and the Schedule Item don't yet show the fee or the access notes; that is the next PR.
- Existing Orders keep a zero fee and their address.

## Open
- Are the fees refundable if the order is cancelled?
- What happens on a missed pickup or a no-show at a meetup?
- Real Meetup availability (days and hours), instead of the operating hours.
