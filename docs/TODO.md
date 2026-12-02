# TODO

## Launch checklist (merged 2026-09-28)
The owner's pre-launch list, checked against the code and the live site (`atunse-five.vercel.app`) on 2026-09-28. **[x]** = verified done (evidence in the line); **[ ]** = still to do, with what's there today. Items already tracked in detail elsewhere in this file say so instead of repeating it.

### Launch blockers found while merging
- [ ] **Privacy Policy must mention the birth month and year collected for age verification.** Booking now asks for them (18+ check) and stores them on the Order, but the published Privacy Policy PDF doesn't say so. Needs a new PDF version from the owner (ADR-0015); do not edit the existing version in place.
- [ ] **Make sure the shop is told about a new booking in production.** Done in code: each booking writes a bell notification and emails the shop inbox (`CONTACT_EMAIL`, the contact form's inbox). What remains: set `CONTACT_EMAIL` and Resend in Vercel (unset means no email, quietly).
- [ ] **Sales tax.** The site charges no tax. New York generally taxes services that maintain or repair tangible personal property, which may include sneaker cleaning and restoration; NJ and CT have their own rules. Confirm with an accountant, then add tax to the estimate, Deposit and totals if needed.

### Legal & policies
- [x] **Privacy Policy**: `public/legal/privacy/2026-09-27-v1.pdf`, linked from the footer, the booking Review step and the contact form's consent. (Its drafting notes still need the legal review above.)
- [x] **Terms of Service**: the Terms of Service & Restoration Agreement, `public/legal/terms/2026-09-27-v1.pdf`, accepted at booking with recorded evidence (ADR-0015); in the footer too.
- [ ] **Refund / cancellation policy**: covered today only by the Terms' section 13 ("Cancellation and Refunds"). Decide whether that's enough or a separate, linked Refund Policy is needed; if so, add it to `src/shared/legal-documents.ts` (it would join the footer automatically).
- [x] **Cookie consent banner**: Silktide Consent Manager (pinned v2.0.1, SRI) mounted in the root layout (`src/features/consent`). It's a UI only for now: no analytics or ad scripts exist to gate, so wire `onAccept`/`onReject` when adding any. Still open: a Cookie Policy page and a Privacy Policy update (section 3).
- [x] **Consent checkboxes**: booking (four risk acknowledgments plus the Terms Agreement: none pre-checked, Confirm Booking disabled until all are ticked, enforced again by `submitOrder`) and the contact form (consent required client- and server-side). Covered by tests.
- [x] **Terms / Privacy links where customers submit**: the booking Review step links the Terms PDF (from its checkbox) and the Privacy Policy; the contact form links the Privacy Policy; the footer links both on every page. There are no online payments yet (see Payments).
- [ ] **Register the DMCA Designated Agent at copyright.gov** (owner; $6, renew every 3 years), then set `DMCA_AGENT_*` in Vercel; `/copyright` and the footer link appear once set (code is in; see `src/shared/dmca-agent.ts`). The Terms PDF should reference the Copyright Policy in its next version (owner/lawyer; ADR-0015 versioning).
- [ ] **Business details** (owner): the footer and Contact page now show the name, location, email and phone from admin Settings → Business Profile (`site-footer.tsx`, `business-profile.ts`). What remains is entering the legal business name and a public email and/or phone there on production.

### Content & claims
- [x] **Unsupported claims removed**: every guarantee (results, safety, timing) is gone (#106), fulfillment copy matches the business (#105, #108), and `copy-rules.test.ts` fails if they come back.
- [ ] **Placeholder / demo content**:
  - the home page reviews look invented (publishing invented testimonials is a legal risk: replace with real reviews or remove);
  - the Process page's step-1 phone photo shows made-up menu prices;
  - the Process and Contact photos are low-resolution crops from the design mockups (replace with originals);
  - confirm the brand list's Fendi and Alexander McQueen (see the client-feedback entry below).
- [ ] **Pricing and service descriptions**: every price and Service description on the site now comes from the `services`/`bundles` tables (Services & Pricing in admin). The owner should confirm the prices, Bundle perks and Add-ons there are current.
- [ ] **Proofread** every page for spelling and grammar.

### Accessibility
Audited 2026-09-28 (axe-core, WCAG 2.0/2.1/2.2 A and AA plus best practice) on every page and every booking step, including the date-picker dialog and the warnings, the mobile menu, and the contact form with its error. Light and dark, desktop and phone: **0 violations** after the fixes below, and keyboard and zoom checks by hand-scripted browser runs. Re-run before launch if pages change.
- [x] **Alt text**: every meaningful image has alt text; decorative ones use `alt=""` on purpose, and the hero photos are `aria-hidden`.
- [x] **Colour contrast** (1.4.3 / 1.4.11): the brand blue was under 3.5:1 as text on the dark theme's backgrounds, so text, links and focus rings now use `--blue-text` / `--focus-ring` (`#2955ff` light, `#8ea2ff` dark: 4.6:1 or better everywhere). Also fixed: the Process page's tan (`#7f644e`) and the gallery subtitle (`#f0f3ff`).
- [x] **Keyboard navigation**:
  - a "Skip to content" link comes first, and every page's `<main id="main-content">` receives it;
  - the gallery scroller is focusable and scrolls with the arrow keys;
  - the theme toggle and FAQs work with Enter;
  - the booking flow works start to finish by keyboard, including the date picker.
- [x] **Dialogs** (mobile menu, date picker): `role="dialog"`, `aria-modal`, labelled; focus moves in on open, Tab stays inside, Escape closes, and focus returns to the trigger (`use-dialog.ts`). The closed menu is `inert`, so its links can't be reached with Tab.
- [x] **Visible focus states**: every Tab stop on the home page shows a focus ring in both themes, including inputs, selects and textareas.
- [x] **Every input has a label and states if it's required**: labels on every field; required fields carry `required`, since the red `*` is hidden from screen readers. Calendar days are announced as full dates ("Monday, September 28, 2026") with their selected state; time slots announce theirs.
- [x] **Heading hierarchy and landmarks**: one H1 per page with no skipped levels (axe `heading-order`, `page-has-heading-one`); every page has a `<main>`; the nav, menu, footer and legal links are labelled landmarks.
- [x] **200% zoom and 320 px reflow**: no horizontal scrolling on any page at 640 px (1280 px at 200%) or 320 px wide.
- [x] **Errors not by colour alone**: every warning and error has an icon and text. Booking warnings are now always-present live regions, so screen readers announce them when they appear.
- [x] **Interactive widgets re-checked 2026-10-17** (code review against the WAI-ARIA patterns plus static-markup tests in `src/features/landing/widgets-a11y.test.tsx`; the unit suite has no DOM, so axe-core itself isn't run there):
  - reviews carousel: it rotated every 3 s with only a hover pause. Now it has a Pause/Resume button (2.2.2), pauses on focus, is silent to screen readers while rotating and polite once paused or stepped;
  - brand logo marquee: the reduced-motion rule made its infinite animation flicker (0.01 ms loop), so it now stops outright; it pauses on hover and the repeated copy is hidden from screen readers;
  - mobile tab bar: the current page now has `aria-current="page"`; before/after carousel buttons are named "Previous photos" / "Next photos";
  - FAQ accordion, nav drawer (`use-dialog.ts`), theme toggle (toggle button with `aria-pressed`), date-picker dialog, mobile book bar, Fall Special banner (heading order, alt text, "Book Fall Special" link text) and our Silktide config (labelled buttons, contrast of our theme colours) read clean.
  - Not verifiable offline: Silktide's own injected DOM (focus order, no focus trap, Escape) and axe on the new carousel button. Check by hand or re-run the browser axe audit.
- [x] **Decision: no third-party accessibility overlay** (accessiBe, UserWay, EqualWeb, AudioEye and similar). Checked 2026-10-17: none in `src`, the layout or the CSP. Don't add one: overlays don't make a site conformant and have drawn FTC action (accessiBe, January 2025). Fix the markup instead.
- [ ] **Screen-reader spot check**: automated tests can't replace listening. Do one pass with VoiceOver (iPhone and Mac) through a booking before launch.

### Booking & forms
- [ ] **Full booking flow, start to finish, on production**: automated tests cover submission, and headless runs reached the Review step on the dev server. A real booking on production hasn't been placed.
- [x] **Required fields and validation**: server-side rules in `submitOrder` and `validateContactMessage`, mirrored client-side, with unit tests for invalid email, phone, address, zip, state, dates, services and photos.
- [x] **Consent can't be bypassed**: the button stays disabled and the server refuses the booking without every acknowledgment, the Terms Agreement and the current agreement version (ADR-0015).
- [ ] **Editing before submission**: the Review step's Edit links exist (service, each pair, schedule, contact); do a manual pass.
- [x] **Order summary and totals**: client and server compute the same estimate. Parity tests cover every Service combination × Add-ons × material × Rush, plus Bundles with Add-ons. There are no discounts; tax is the blocker above.
- [ ] **Confirmation page**: manual pass on production.
- [ ] **Confirmation emails**: blocked on Resend (`RESEND_API_KEY` / `EMAIL_FROM`, above).
- [ ] **Cancellation / rescheduling**: no customer-facing flow exists. Decide: by email/contact form for launch (per the Terms' section 13), or build it.
- [x] **"My bookings" / customer account**: built (`/account`), read-only.

### Payments
Online payment isn't built: Stripe is planned behind `FEATURE_STRIPE_ENABLED` (off). Deposits are paid by Zelle and confirmed manually by the owner (ADR-0002).
- [x] **No double submission**: a per-booking idempotency key returns the same Order on retry (ADR-0012), and a changed retry is refused (#76).
- [x] **Amount matches the displayed total**: the estimate and 50% Deposit are computed server-side from the catalog, and parity tests keep the page's total identical.
- [ ] **Successful / declined / abandoned payment, refunds, production keys, test-mode cleanup**: all wait on the Stripe integration. For Zelle launch: set `ZELLE_RECIPIENT` / `ZELLE_NAME` (above) and decide how refunds are handled (manually, per the Terms' section 13). Manual (Zelle/Cash) refunds are recorded from the Payments screen; card refunds still wait on Stripe.

### Security & authentication
- [x] **HTTPS everywhere**: live, HTTP redirects to HTTPS (308), and HSTS is sent (`max-age=63072000; includeSubDomains`) along with nosniff, frame, referrer and permissions headers (#88).
- [ ] **Production secrets**: set in Vercel; mark them "Sensitive" there, and keep secrets out of `NEXT_PUBLIC_*` (today only `NEXT_PUBLIC_ASSETS_BASE_URL` is public).
- [x] **Customer auth and sessions**: email sign-in codes and HMAC-signed session cookies (ADR-0014), kept separate from admin sessions.
- [x] **Admin routes require server-side authorization**: `src/proxy.ts`, a second check in the admin layout, and a role check in each use-case (#88), with tests.
- [x] **Customers can't see others' bookings**: the photos endpoint checks ownership and answers 404 otherwise (tests). My bookings (`/account`) loads only the signed-in customer's Orders and refuses anonymous callers and admins (`list-my-orders.test.ts`).
- [x] **Customers can't reach admin pages or APIs**: admin and customer are separate roles, sessions and cookies (ADR-0014), with tests.
- [x] **Rate limiting**: uploads, orders, contact, sign-in code requests and guesses, and admin sign-in (per IP and per account), in `src/shared/rate-limit`.
- [x] **Server-side input validation**: zod request shapes plus the use-case rules on every public route.
- [x] **CORS**: the photo bucket allows only the site's origins, POST only (#107); the API sends no CORS headers (same-origin only).
- [x] **Cookie flags**: session cookies are `HttpOnly`, `Secure` in production and `SameSite=Lax`.
- [x] **No secrets in frontend code or Git history**: the #88 scan found none. GitHub's secret scanning is on; push protection is still off (Housekeeping).

### SEO & social
- [x] **Unique page titles**: every page has its own title, home included (`shared/site/page-metadata.ts`).
- [x] **Meta descriptions**: one per customer page.
- [x] **Open Graph / social sharing metadata**: Open Graph and Twitter tags per page, with `public/images/og-default.jpg`.
- [x] **Favicon**: `src/app/icon.svg`, a placeholder mark: replace with the real brand mark.
- [x] **Canonical URLs**: set per page from `SITE_URL` (falls back to Vercel's production hostname). Set `SITE_URL` when the custom domain exists.
- [x] **`robots.txt`** and **sitemap**: `src/app/robots.ts` and `sitemap.ts`.
- [x] **Indexable, no staging noindex**: only the production deployment is indexable; previews, dev, `/coming-soon` and the 404 send `noindex`.

### Mobile & browser testing
- [x] **Layouts in every browser engine** (2026-09-28): every page in light and dark on WebKit (Safari's engine), Chromium and Firefox, emulating iPhone SE, iPhone 15 (portrait and landscape), Pixel 7, Galaxy S9+, iPad Mini (both orientations), iPad Pro 11 and Galaxy Tab S4, plus desktop Safari at 1280/1440 and Firefox at 1024/1280. The booking flow was walked from the service through the date picker to Review on each. Result: no horizontal scroll, overflow or nav collisions. Fixed along the way:
  - The closed menu drawer's shadow showed as a grey band down the right edge of every page.
  - The booking page's tablet rules (one column at 900px and under) were overridden by later base rules, so tablets got two cramped columns; the step indicator also ran under the summary up to 1140px.
  - iOS zoom on field tap (fields were 13.5px; now 16px on touch screens); fields are 44px tall.
  - Booking step indicator (from a customer's iPhone screenshot): on screens 1180px and under it wrapped like text (three steps, then two, with dangling rules). It's now one row of circles with names underneath, and the rules up to the current step are blue.
  - The date picker sheet uses `dvh`, so iOS Safari's toolbars don't cover it.
  - Safari drew selects 21px tall; the tablet nav crowded "Contact" into the theme toggle (links move to the menu at 641–820px); FAQ rows are tappable across their full width; content scrolled into view stops above the phone tab bar.
  - Tap areas of 44px on touch for the menu button, social icons, carousel arrows and toggles; "View pricing & book now" no longer wraps at 320px.
- [ ] **Real devices**: emulation can't show iOS Safari's toolbars, input zoom, the home-indicator area or how taps feel. Book once (up to Review) and send a contact message on a real iPhone and an Android phone, and check the menu and date picker on an iPad.
- [ ] **Real desktop browsers**: the desktop checks ran in the browser engines (WebKit, Chromium, Firefox), not the browsers themselves. On a Mac and a Windows PC, open every page and book up to Review in Safari, Chrome, Firefox and Edge, including at a narrow window width (the menu) and with the theme toggled.

### Performance
- [x] **Large images**: both hero images are WebP now (110 KB and 160 KB). Images still use plain `<img>`, so nothing is resized per device.
- [ ] **Lazy loading**: step and FAQ photos load lazily; audit the rest.
- [ ] **Core Web Vitals, unnecessary JavaScript, slow connections**: not measured.
- [ ] **Console errors and broken images**: none on the pages checked in headless runs; do a full pass.
- [x] **Database indexes, once the admin screens are ready for launch**: migration `admin_query_indexes` adds `orders(pickupDate)`, `orders(accountId, createdAt)`, `items(orderId)`, `items(status)`, `payments(createdAt)`; `orders(createdAt)`, `appointments(startsAt)` and the Messages, Inventory, Reviews and Notifications indexes are in `schema.prisma` too.
  - [ ] Check the busiest queries (Overview, Orders list, Calendar, Messages) with `EXPLAIN ANALYZE` against production-sized data before adding more.

### Links & navigation
- [ ] **Every nav and footer link**: checked in headless runs (Services, Gallery, Process, About, Contact, and the Terms and Privacy PDFs). Do a full manual pass.
- [ ] **Broken links and 404s across every page**: only the nav and footer have been checked. Crawl the production site (every page, including in-page links, buttons, images and the legal PDFs) with a link checker, e.g. `npx linkinator https://atunse-five.vercel.app --recurse`, and fix anything that answers 404 or errors. Re-run after the custom domain is live.
- [ ] **Refund Policy and Cookie Policy links**: don't exist yet (see Legal).
- [x] **No links to placeholders**: nothing on the site links to `/coming-soon` any more.
- [x] **Logo returns to the homepage** (`SiteNav` brand links to `/`).
- [x] **Custom 404 page**: `src/app/not-found.tsx`.

### Production & operations
- [ ] **Production database**: Neon, set through Vercel; confirm the Neon Vercel integration (entry above).
- [ ] **Database backups**: confirm Neon's point-in-time restore and retention window on the current plan.
- [ ] **Domain and DNS**: production is only `atunse-five.vercel.app`. When a custom domain is added, also add it to the photo bucket's CORS (entry above).
- [x] **SSL certificate**: Vercel-managed and valid on `atunse-five.vercel.app` (HTTPS verified); a custom domain gets one automatically.
- [ ] **Error monitoring and logging**: none (only Vercel's own logs). Add one (e.g. Sentry) before launch.
- [ ] **Transactional email provider and sender authentication**: Resend isn't configured (entry above); verifying the sending domain in Resend sets up SPF and DKIM.
- [ ] **Uptime monitoring**: none.
- [ ] **Remove test accounts and data**: production may still hold smoke-test Orders (see "Legacy orders with a blank `contactPhone`" above). Check for them, and any test Customer Accounts, and remove them before launch.
- [x] **No debug logging**: the only log output is the console email fallback, which masks recipients and hides subjects in production.
- [x] **No development-only endpoints**: the local-storage upload route (`/api/v1/uploads/local`) refuses to run in production.
- [ ] **Analytics**: none. Decide; adding it means updating the Privacy Policy and the cookie decision above.
- [ ] **Production environment variables**: the full list is in `docs/DEPLOYMENT.md`; still missing are Resend, `CONTACT_EMAIL` and Zelle (entries above).
- [ ] **Final production smoke test** (below).

### Final launch test (manual, on production, desktop then mobile)
- [ ] Visit the homepage as a new customer.
- [ ] Browse services and pricing.
- [ ] Start a booking.
- [ ] Select services and add-ons.
- [ ] Review and edit the order.
- [ ] Accept the required agreements.
- [ ] Complete checkout. *Today: the booking submits and shows Zelle deposit instructions; there's no online payment.*
- [ ] Confirm payment. *Today: the owner marks the Zelle deposit received with Mark Paid (Overview → Needs Attention → Pending Payments).*
- [ ] Confirm the booking appears in the customer's account. *My bookings (`/account`) is built, but it sits behind `FEATURE_CUSTOMER_SIGN_IN_ENABLED`, which needs Resend for sign-in codes.*
- [ ] Confirm the customer receives the confirmation email. *Needs Resend.*
- [ ] Confirm the booking appears in the admin dashboard. *It does on the Overview (Recent Orders), verified locally 2026-09-30; repeat on production.*
- [ ] Test admin actions on the booking.
- [ ] Test the cancellation and refund path.
- [ ] Repeat the critical flow on mobile.

## Admin Overview: replace sample data and placeholders with real data

The Overview (`/admin`, design `scratch/overview-dashboard.jpeg`) no longer shows any sample data: `sample-data.ts` and every `TODO(sample-data)` marker are gone (checked 2026-11-23). What's left below is placeholders and design extras.

**Sample data (all replaced):**
- [x] **Unread Messages** count: real count of CUSTOMER Messages with `readAt` null in unarchived Conversations; its dialog (`?attention=messages`) has Mark read and an email Reply.
- [x] **Low Stock Items** count: real count of active Inventory Items with `stock <= lowStockAt`; `?attention=low-stock` lists them with Adjust stock. Items are added from the Inventory screen (`/admin/inventory`).
- [x] **Recent Reviews**: the latest PUBLISHED ones, with `?reviews=all` (Publish, Hide, Reply). Follow-up: how reviews arrive (a link sent after Completed via Request Review, or imported from Google/Instagram); until then the panel shows an empty state.

**Placeholders (real data exists, but the design shows more):**
- [x] **Pending Payments: Zelle/Cash split**, from PENDING Deposit Payments (#119).
- [x] **Order #: ATU-1008 numbers** in Recent Orders and Today's Schedule (#119).
- [x] **Today's Schedule: return drop-offs.** It reads SCHEDULED Appointments of both kinds (#119); a Return now appears once the owner books one from Order detail or Ready to Return ("Book return visit").
- [x] **Schedule Item: Reschedule.** Done from the dialog (`?visit=<id>&reschedule=1`): any slot in the booking window, no customer lead time (only slots not yet started), two visits may share a slot (booking has no capacity rule), confirm step, customer emailed after a real change. Moves the Appointment only, never the Order's booked collection time. Idempotent on the time the owner saw (no key column; ADR-0012).
- [ ] **Reschedule / Return polish.** A failed customer email after a saved change is only warned about on screen (no outbox, ADR-0006). A cancelled Return row is reused on rebooking, but nothing cancels Appointments yet. (Done: the picker reads Settings' operating hours like booking does, and the Calendar opens the same Schedule Item dialog, so it reuses `VisitSlotPicker`.)
- [x] **Schedule Item: completing a visit moves the pairs.** "Mark as Completed" now also moves the Order's pairs in the same transaction: a Collection takes each Awaiting Sneakers pair to In Progress (audit `STATUS_TRANSITION`, reason `COLLECTION_COMPLETED`), a Return each Ready for Drop-Off/Shipping pair to Completed (reason `RETURN_COMPLETED`). Pairs not yet approved, or held on the Deposit or Balance, stay, and the dialog lists who moved and who didn't, and why. A replay changes nothing. There's still no `completedAt` column; add one if the Calendar wants it.
- [ ] **"Revenue" as payments received** rather than booked estimates. Unblocked: Payments are confirmed through Payment rows and the Payments screen exists (#161), but `get-admin-overview.ts` still sums `liveEstimate(order)` as `bookedRevenue`. Decide whether the card shows received, booked, or both.
- [x] **Links "View all orders" and "View calendar"** open the All orders (`?orders=all`) and Upcoming visits (`?visits=upcoming`) dialogs (`panels/overview-panels.tsx`).
  - [ ] Both screens exist now (`/admin/orders`, `/admin/calendar`). Decide whether these links go there instead of the dialogs (a two-line change).
- [x] **Links:** "View orders" and "View all": Recent Orders, Today's Schedule and Reviews link to their screens; the Low Stock dialog links to Inventory.
- [x] **Recent Orders row "…" menu:** Open order, Mark Paid (the pending Deposit, else Balance, through `confirmPayment` by its own method; Pending Payments picks another) and Cancel order (`cancelOrder`, each live pair through `transitionItemStatus`).
- [ ] **Needs Attention panels are read-only except Mark Paid:** Ready to Return and Needs a Quote list their Orders and link to the Order dialog (`?order=`), where the actions live. The Ready to Return stat card no longer links to `Orders?status=READY_FOR_PICKUP_SHIPPING`; it opens the panel. Pending Payments now lists Deposits and Balances (tabs, Mark Paid with a Zelle/Cash choice); the Order dialog's Payment Information also marks a Balance received.
- [ ] **Notification bell** in the top bar: done for `NEW_BOOKING`, `PAYMENT_RECEIVED` (every path that marks a Payment received) and `LOW_STOCK` (when an active Inventory Item crosses its alert level). Still to write: customer messages and new reviews, once customers can send either from the site.
- [x] **Order detail** (`?order=<id>` dialog opened from Recent Orders): customer, pairs with Services, status timeline timed from the audit log, payment, notes, and Update Status (next step or Cancel, via `transitionItemStatus`). Still to build from the design:
  - [x] **Edit Order** (`?order=<id>&edit=order`): contact, address and every pair's brand, model, size, colorway, material, condition and description, saved in one transaction (`updateOrderDetails`) with an optimistic check on the Order's `updatedAt`. Changes are audited as `DETAILS_EDITED` (per pair, with before/after) and `ORDER_CONTACT_EDITED` (Order-level, field names only). Not editable here: fulfillment method, dates and slots (rescheduling), price, services, status, and the Account's own email (ADR-0014).
  - [ ] **The dialog's "…" menu** has no feature behind it yet, so it isn't drawn. The drop-off fee and tax are still editable only in the database (the quoted price is set by Send Quote).
  - [x] **Order-level audit log:** `OrderAuditEntry` records `ORDER_CONTACT_EDITED`, `ORDER_NOTE_ADDED` and `ORDER_RESCHEDULED`. Contact edits made before it existed stay on the first pair (no backfill).
  - [x] **Add a note**: a textarea and Add note in the Notes section (`addOrderNote`, 1-2000 characters, admin-only), newest first. Notes are append-only: no edit or delete yet, and no idempotency key (a Note has no key column, so a deliberate second click adds a second note).
  - [x] **Quote a pair and record approval**: Send Quote (price in dollars, confirm step, one transaction sets `Item.priceCents` and moves Under Review to Quote Sent, audit action `QUOTE_SENT`, emails the customer) and "Customer approved" (Quote Sent to Approved, audit action `APPROVAL_RECORDED`, actor recorded). Update Status no longer offers Quote Sent or Approved; it still holds a pair at Approved until the Deposit is paid. The admin API route now applies the same rule (via `transitionItemStatus`).
  - [x] **Customer email on status change**: Quote Sent, Ready for Drop-Off/Shipping and Cancelled only (`src/features/orders/status-emails.ts`); internal steps stay silent.
  - [x] **Balance payment record**: a PENDING `BALANCE` Payment (quoted total with Rush, less the Deposit, same formula as the quote email) is created in the transaction that readies the Order's last live pair, idempotent on `balance:<orderId>`. It follows a cancelled pair, is dropped (FAILED) when the Order is cancelled, and holds Completed until the owner marks it received (`confirmPayment`, audit `MANUAL_PAYMENT_CONFIRMED`). Still open: drop-off fee and tax aren't in the quoted total until they're computed (see Open questions in CONTEXT.md), and a dropped Balance shows as Failed because the schema has no Cancelled payment status.
  - [ ] **Email failures aren't retried**: a status/quote email that fails is logged (quote: the dialog tells the owner) and not resent; move to the outbox (ADR-0006) when it lands.
  - [x] **Per-Service prices**: each pair lists catalog base prices ("from" ones marked with a quoted-minimum note), a separate Suede fee line, and the quote beside the estimate; Breakdown lines use the current catalog (the header shows the stored estimate) until prices are stored per Item. Bundle pairs list their Bundle Services with no price, price their Add-ons, and the Order shows one Bundle price line.
- [ ] **Per-chart range dropdowns** ("This Week" on each chart in the design): today one range picker scopes the whole page, so the numbers always agree. Revisit only if DJ wants charts on different ranges. (The chips now open the shared range picker, still one range for the page.)
- [ ] **Brand panel photo:** a 180×198 crop of the design image (`public/images/admin/brand-sneaker.jpg`), soft on retina screens. Replace with a proper photo.
- [x] **Search** in the top bar: submits to the All orders dialog (`?orders=all&q=`), which matches order number, name, email and phone.
- [x] **Booking reads Settings** (ADR-0016): done 2026-11-17: slots come from `operating_hours`, the Fulfillment switches are honoured by the flow and `submitOrder`, and the parity test is gone.
- [ ] **Settings tabs not modeled yet:** Notifications, Payments, Shipping & Pickup, Email & Templates, Team (multi-admin, see "Still to grill") and Billing. Design each when its tab is designed.

## Housekeeping
- [x] Before/After section used to fake a side-by-side split with CSS on one stacked photo — real, separate before/after image pairs now exist in both `scratch/landing-mock.html` and `public/images/landing/` (Services grid also swapped to real category photos).
- [x] `/booking`'s contact step now checks email and US phone format with the same rules `submitOrder` enforces server-side (`src/features/booking/contact-rules.ts`).
- [x] Dependency security alerts: upgraded to Next 16 / React 19 / Node 24 LTS (Next 16 ships the patched PostCSS; Vitest 5, tsx and ESLint 9 cover the dev-tooling advisories).
- [ ] Deploys currently run through Vercel's native Git integration (Production Branch = `main`), not through `release.yml`. Gate production behind the `v*` tag `Release` creates instead once there's a real reason to (manual approval gate, stricter control than "Production Branch = main" gives) — full removal/rewire steps in `docs/DEPLOYMENT.md`'s "Future: gate deploys through git-flow" section.
- [ ] Confirm the Neon Vercel integration (not just a pasted `DATABASE_URL`) is installed so Preview deployments get an isolated database branch instead of sharing one — see `docs/DEPLOYMENT.md`.
- [x] Landing page CTAs used to be inert placeholders. Every "Book Now" CTA now links to `/booking`.
- [x] **Connect `/booking` to the real order submission** — single pair only. Confirm Booking uploads photos (presigned, ADR-0004) and submits to `POST /api/v1/orders`. Schema, API and `submitOrder` now take Fulfillment Method, address, collection date/slot, mail-in date, Services, material, Rush and contact name. Prices moved server-side (`service-catalog.ts`) with a parity test against `services-data.ts`. The Review step has a real Policy Acceptance checkbox, and the confirmation shows the Deposit and Zelle instructions.
- [x] **Photo storage in production.** Verified 2026-09-28: production (`atunse-five.vercel.app`) issues upload targets on the Neon bucket `atunse-images` (201), and a real browser upload from the site succeeds (204). The bucket's CORS is locked down (see below).
- [ ] **Launch blocker: set `ZELLE_RECIPIENT`/`ZELLE_NAME`** in Vercel. Without them, customers are told payment instructions will follow by email, and nobody sends that email yet.
- [x] **Legal PDFs** (both version 2026-09-27-v1) ship at permanent versioned URLs, `public/legal/terms/` and `public/legal/privacy/`: the Terms of Service & Restoration Agreement (linked from the booking's Terms Agreement checkbox) and the Privacy Policy (linked from the booking Review step), both also in the footer. To publish a new version, add a new file (never overwrite one) and update `src/shared/legal-documents.ts`; see `public/legal/README.txt`.
- [x] **Terms acceptance evidence** (ADR-0015): every Order records the agreement version, URL and SHA-256 it accepted, each acknowledgment, and when.
- [ ] **Before launch: final legal review of both PDFs.** Their last pages still carry drafting notes meant for the owner, not customers. The Terms has a "Website Acceptance / Recommended checkout language" section and a "Legal notice: This document is a business-oriented template…". The Privacy Policy has an "Implementation note" (verify the payment processor, analytics, pixels, email/SMS, hosting/database and cookie technologies actually in use), the same "Legal notice", and says "Before launch, Atunse should ensure that the website displays a monitored contact method for privacy requests". Have counsel review them, then publish versions without those notes. Both also still say **"pickup"** (the Terms' section 11 "Pickup, Delivery and Shipping" and section 14's "arranging pickup, delivery, or shipment"; the Privacy Policy's "pickup details" and "pickup, delivery, and shipping information"): update them to Pickup & Return (DJ collects and drops back off), Local Meetup and Mail-In when they're revised.
- [x] **Contact page** (`/contact`): the contact form emails the shop's inbox with Reply-To set to the customer; linked from the nav, footer and booking summary.
- [ ] **Before launch: set `CONTACT_EMAIL` to a monitored inbox** (with Resend configured), or the contact form answers "unavailable". The Privacy Policy points customers there for privacy requests. Booking also tells customers to email this address to cancel a booking or close their account (Review, Confirmation and the confirmation email); unset, the page points them to the contact form, which then answers "unavailable", and the email says "Reply to this email", which reaches `EMAIL_FROM` — so that sender must be monitored too.
- [ ] Contact messages live only in the shop's inbox. If they ever need tracking (who's been answered), store them and add an admin view.
- [ ] **Where Mail-In customers ship to.** The confirmation and email say "We'll email you where to ship your pair", but nothing sends that email yet. Decide whether the shop address goes on the confirmation directly.
- [x] **Upload security hardening** (#77). Done in the app: per-IP rate limits on uploads, orders and both sign-in code routes (`src/shared/rate-limit`); every photo copied out of its upload target's reach and verified (it exists, and its bytes and stored type match its image type) before an Order is created; targets capped at the declared size and valid 5 minutes; one photo cap of 10 **per pair** on route and use-case (a Bundle carries up to 30; the server copies and checks them at most 10 at a time). Still to do by hand:
  - [x] **Apply the bucket CORS** (2026-09-28): `atunse-five.vercel.app`, `*.vercel.app` and `localhost:3000`, POST only, replacing the any-origin rule. Neon honours the `*.vercel.app` wildcard (preflight from a preview origin: 200). The previous rule is saved in `docs/storage/`; how to revert is in `docs/DEPLOYMENT.md` ("Reverting the bucket's CORS").
  - [ ] **Add the custom domain to the bucket CORS** once there is one (`docs/DEPLOYMENT.md`, "Adding an origin"), or uploads from it will fail.
  - [ ] **Clean up abandoned uploads** now and then: `STORAGE_CLEANUP_DATABASE_URL=<the database for this bucket> npm run storage:cleanup` (dry run), then add `-- --apply`. Uploads are throwaway once a booking copies them; this also removes uploads from bookings never submitted. It never reads `DATABASE_URL`, and refuses to delete if none of the database's photos are in the bucket. Could become a Vercel cron route later.
  - [ ] **Scope the storage keys** in Neon's console to this one bucket: read, write and **list**. `storage:cleanup` needs `s3:ListBucket`, and so does a clean "photo not uploaded" answer on AWS (without it, a missing object is a 403, which the app also handles).
- [ ] **`npm audit` reports 5 "high" findings, all one dev-only advisory: accepted until a patch exists** (checked 2026-10-03).
  - **The advisory:** `braces` ≤ 3.0.3 can exhaust the stack on deeply nested glob patterns ([GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)). The other four entries are the chain that pulls it in: `eslint-config-next` → `@next/eslint-plugin-next` → `fast-glob` 3.3.1 (pinned) → `micromatch` → `braces`.
  - **Why it's accepted:**
    - No patched `braces` exists; 3.0.3 is the latest release.
    - Even `@next/eslint-plugin-next` 16.3.8 pins the same `fast-glob`.
    - It runs only inside ESLint, on glob patterns from our own config, so no user input reaches it, and it never ships to production.
    - GitHub auto-dismissed it as Dependabot alert #39 (development scope).
  - **Don't run `npm audit fix --force`.** It "fixes" this by downgrading `eslint-config-next` to 14.2.35, which breaks the lint setup on Next 16 and brings in a vulnerable `glob` (GHSA-5j98-mcp5-4vw2).
  - **Re-check** when `braces` > 3.0.3 is published: `npm update braces` should then clear it with a lockfile-only change, no override needed.
  - **Still 3.0.3** (checked 2026-11-23). `next` is on 16.3.8; `eslint-config-next` is still 16.3.6, so bump it to match.
- [ ] **Turn on GitHub's security settings** (repo admin only, Settings → Code security). Checked 2026-10-01: secret scanning is **on**; Dependabot security updates and push protection are still **off**. See `docs/DEPLOYMENT.md`.
- [ ] **Content-Security-Policy: nonce-based scripts.** The policy is **enforced** since 2026-11-17 (`CSP_REPORT_ONLY=true` falls back to report-only). Still open: replacing `'unsafe-inline'` in `script-src` with a per-request nonce. A nonce makes every page render dynamically, giving up the cached customer pages: decide that trade first. Steps if it goes ahead:
  1. Generate a per-request nonce in `src/proxy.ts` (widen its matcher to pages), pass it to Next, and replace `'unsafe-inline'` in `script-src` with `'nonce-…' 'strict-dynamic'`.
  2. Deploy a preview with `CSP_REPORT_ONLY=true`, browse it (landing, services, booking with a photo upload, admin, the Silktide banner) and fix violations before enforcing.
- [ ] **HSTS preload.** HSTS is sent with `includeSubDomains` but without `preload`. Add `preload` and submit the domain at hstspreload.org only once every subdomain serves HTTPS; it's hard to undo.
- [ ] **Before turning on `FEATURE_CUSTOMER_SIGN_IN_ENABLED`:** set `RESEND_API_KEY` and `EMAIL_FROM` (a sender on a domain verified in Resend). Without them, sign-in codes only reach the server log and customers can't sign in (ADR-0014).
- [x] **Customer "my bookings" page.** `/account` lists a signed-in customer's own Orders and photos (read-only, behind `FEATURE_CUSTOMER_SIGN_IN_ENABLED`). Follow-up: self-serve cancel/reschedule.
- [ ] **Move admins to email sign-in codes** once Resend is live, and retire the interim admin password login (ADR-0005 addendum).
- [ ] **Legacy orders with a blank `contactPhone`.** The ADR-0014 migration marked pre-booking-flow smoke-test orders that had no phone with `''`. Check production for any before launch.
- [x] **Landing booking panel copy** now matches the catalog and ADR-0010 (#105): prices come from `SERVICE_CATALOG`, no prepaid-label promise, and the local tab is "Local Drop-Off".
- [ ] **Release back-merge PR can't be opened automatically.** `release.yml`'s `back-merge-to-develop` job pushes `chore/back-merge-<sha>`, but `gh pr create` fails with "GitHub Actions is not permitted to create or approve pull requests" (repo setting is off). Turning the setting on isn't enough: PRs opened with `GITHUB_TOKEN` don't trigger CI, and `develop` requires the `test` check. Fix by giving the job a fine-grained PAT secret (Contents + Pull requests write) for `gh pr create`, or have the job print a compare link for a manual PR instead of failing. Checked 2026-11-23: the job still ends at `gh pr create` (the 0.7.1 back-merge, #176, was opened by hand), but `develop` and `main` both say 0.7.1 now, so nothing has drifted. Eleven `chore/back-merge-*` branches are left on the remote: ten are merged into `develop`, and `c7d07b4` (0.7.0) was superseded by `8bfc4b4` (0.7.1). Delete them all.

## Client feedback — landing page & booking flow (2026-09-26)
Raw feedback checked against current code. Items already done or already
tracked elsewhere are marked; everything else is new.

- [x] **Separate cleaning vs. restoration turnaround messaging.** Services page shows its own badge on Cleaning ("Typically 72 hours") and Restoration ("Typically 5–10 business days"); worded as estimates since #106.
- [x] **"Brands we restore" list** — already matches the requested list (Nike, Jordan, Adidas, New Balance, Gucci, Prada, Dior, Balenciaga, Louis Vuitton) plus Fendi and Alexander McQueen, in `src/features/landing/brand-logos.ts`. Confirm the two extras are wanted before launch, otherwise trim to exactly the requested list.
- [x] **Brand lockup copy** — "Atunṣe" + "RESTORE & REVIVE" changed to "Atunṣe" + "POWERED BY RESTOREDBYDJ" in the nav/footer brand mark and the mock.
- [x] **Suede fee** now real — `computePricing`/`computeMultiServicePricing` in `booking-flow.tsx` adds the fee only for `suedeFee: true` services when Suede is actually selected.
- [x] **Booking flow has no way to capture contact info** (defaulted to hardcoded "John Doe" / "john@example.com") — fixed in both `scratch/landing-mock.html` and the real app: `contact-step.tsx` is a real step 4 ("Your Info"), gates Continue until name/email/phone are filled, and `ReviewStep`'s CONTACT card Edit button works again.
- [x] **Rush option** added to the contact step — confirmed flat +$20 fee, factored into `computeMultiServicePricing` in `booking-flow.tsx`.
- [x] **Photo upload is required**, not optional, in the pair-details step (`PairForm`, both the mock and the real app) — `DetailsStep`'s Continue button won't advance without at least one photo per pair.
- [x] **Before/After section shows service + price** under each result now (`before-after-carousel.tsx`'s `serviceLine`, and the mock).
- [x] **Sticky mobile "Book Now" bar** — added, then removed on 2026-12-01 feedback: it stacked on the tab bar, which already has Book.
- [x] **Social media is linked** — footer's Instagram/TikTok/YouTube icons are real `<a href>`s to `@RestoredByDJ`/`@RestoredByDj` now, in both the real app and the mock.
- [x] **CTA copy: "Book a restoration" → "Book Now."** Done in `src/features/landing/book-restoration-cta.tsx`.
- [x] **Continue-button warnings are announced by screen readers**: each step's `role="status"` warning (service, details, schedule, contact) is now always in the page and fills in when needed, so the change is announced.
- [ ] **Photo dropzone nit** (`src/features/booking/pair-form.tsx`): a drop that misses the dropzone itself still makes the browser open the file (a window-level `dragover`/`drop` guard would cover that). (The per-photo remove control this entry also asked for exists now.)

## Client feedback: handoff options, fees, bundles, fixes (2026-12-01)
Plan, estimate and DJ's open decisions: `docs/plans/feedback-2026-12-01.md` (client doc: `docs/plans/feeback_12_1_26.MD`).
- [x] **PR 1 Quick fixes & copy** (#180): "Learn more" links, cookie icon, drop the duplicate sticky Book bar, copy table, brand strip as text. Rush, the Suede total, Contact CTAs and logo alt text already work: wording changes only (see the plan's item check).
- [x] **PR 2 Bundles + Services page** (#181): new 4-bundle lineup (tagline, value line, tag), Services page Add-ons/Bundles/Pickup & Shipping sections. Before Dec 21 (boot deal).
- [x] **PR 3 Handoff domain** (#182): ADR-0018, `MEETUP` method, handoff fee by ZIP zone, Order columns, `submitOrder` validation. Supersedes the "Return leg" decision below (customer name becomes "Pickup & Return").
- [x] **PR 4 Booking Step 3 UI** (#183): three handoff cards, validation, fee in summary and Review. Needs the prototype `booking-step3-handoff.html` in `scratch/`.
- [x] **PR 5 Fees everywhere else** (#184): emails, admin Order detail (fee line, zone, access notes, Meetup spot), Edit Order for a Meetup, Services page Pickup & Shipping table, FAQ and bundle copy, sitewide "Local Drop-Off" rename and the copy-rule test.
- [ ] **Edit Order address change doesn't recompute the fee or zone.** Changing a Pickup & Return address on Edit Order keeps the stored fee and zone; recompute (and audit) it, or refuse a move to another zone.
- [ ] **Fee amounts editable in admin Settings** (today they are constants in `orders/handoff-fees.ts`).
- [ ] **DJ decisions still open:** Local Meetup availability (today the Operating Hours), whether the fee is refundable, the missed-pickup policy, confirmation of the 110 ZIP prefix (Nassau, not Queens; only 11004/11005), and the wording of the status "Ready for Drop-Off/Shipping" (customers read it as the status label in My bookings; the name is kept for now).

## Still to grill (architecture/design/decisions not yet interviewed)
- [x] **Return leg** (decided 2026-09-28; superseded by ADR-0018, which names it Pickup & Return and adds Local Meetup): the local Fulfillment Method is **Local Drop-Off** (renamed from "Pickup" on the site and in the docs): DJ collects the pair at a booked time and drops it back off. Mail-In pairs are shipped back. The status reads "Ready for Drop-Off/Shipping"; code names (`PICKUP`, `READY_FOR_PICKUP_SHIPPING`, `pickupDate`) are unchanged, so no migration.
- [ ] Multi-admin/staff invite flow — access-control seam exists (ADR-0005: `admin` role, per-use-case checks), but the actual invite/onboarding UX and any role subdivision (staff vs. owner) isn't designed yet.

- [ ] Stripe integration for card/Apple Pay payments — build behind a feature toggle (off by default until ready to enable in production). Zelle/Cash manual confirmation (ADR-0002) works independently and is not gated by this toggle.
- [ ] SMS notifications (Twilio or equivalent) — build the adapter now, gate actual sending behind a feature toggle (off by default) until there's budget to pay for real sending. See ADR-0009. Email (Resend) covers all required notification events in the meantime.
- [ ] Customer data import — a dedicated admin-only screen/flow to import existing customer records, format TBD. Not an MVP-launch blocker; build once the source format is confirmed.
- [ ] Mail-in label generation via a third-party carrier API (e.g. Shippo/EasyPost) — behind the same adapter pattern as address validation. Not in MVP; MVP only captures/validates the shipping address (ADR-0010).
- [x] **Messages inbox screen** (`/admin/messages`, design `scratch/messages.jpeg`): list with search/status tabs/channel filter, thread view (reuses the owner's reply and "Mark read" actions; Archive; New Message emails the customer), 25-per-page list, and a right-side Order + Customer context panel. A Conversation can still have no Order (`orderId` is optional); the context panel shows Customer Information only then. Customer-side replies still don't exist — only the admin inbox.
- [x] **Booking reads the catalog from the database** (ADR-0016 step 2): done 2026-11-17 (ADR-0016 amendment): `bundles.pairServiceIds`/`endsAt` and `services.alsoFrom` carried into the tables; the parity test is gone.
- [ ] **Decide tax (the Pickup & Return fee is built, ADR-0018)** (Order detail design shows 8.875% tax): Orders can store both; nothing computes them yet (CONTEXT.md open question).
