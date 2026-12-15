Overview
The biggest change is a redesigned booking Step 3 with three handoff options and a pickup fee based on ZIP code; everything else is fixes and copy updates across restoredbydj.com. Work top to bottom — sections are in priority order.

Booking Step 3 redesign — replaces "Local Drop-Off" with Local Meetup, Pickup & Return, and Mail-In. A clickable prototype is attached (booking-step3-handoff.html).
Pickup and shipping fees — new fee rules, shown in booking and on key pages.
Bundles — new 3-pair lineup and copy.
Bugs — dead links, missing services, suede fee not adding to the total.
Mobile layout — overlapping buttons and wrapping glitches.
Copy and consistency — naming, typos, pricing wording.
SEO and accessibility — duplicate logo descriptions, social preview images.

1. Booking Step 3 redesign
   Step 3 becomes "How should we get your pair?" with three options; the customer gets their pair back the same way they handed it off. The attached prototype (booking-step3-handoff.html) shows the layout, validation and fee logic — open it in a browser and click through. Prices sit in a CONFIG object at the top of its script.

Option

Price shown on card

Fields when selected (\* = required)

Local Meetup

Free · $0

Location shown: 90-15 Queens Blvd, Elmhurst, NY 11373 + Google Maps link. Date*, time slot*, mobile number\*

Pickup & Return

from $10 · Free in NYC on $100+

Street*, Apt (optional), City*, State* (NY/NJ/CT only), ZIP* (5 digits), pickup date*, pickup window*, mobile number\*, access notes (optional)

Mail-In

$15 return · Free on $100+

Return shipping address: Street*, Apt (optional), City*, State* (2 letters), ZIP*

Behavior

Nothing is preselected. Continue with no option chosen shows: "Choose how you'd like to hand off your pair."
Selecting an option reveals only its panel.
Continue validates the open panel, highlights invalid fields with inline messages, and focuses the first one. It does not advance until valid.
Dates: earliest selectable is tomorrow.
Phone: must be 10 digits.
Pickup & Return: the fee is calculated from ZIP + state as the customer types (rules in section 2). Show a note under the form, e.g. "Queens / Brooklyn: $10 pickup & return. Add $50 more to your order for free pickup."
Order summary sidebar: add a fee line under the services. When free, show the base fee struck through + "FREE". Total updates live.
Meetup times and pickup windows in the prototype are placeholders — DJ will supply real availability.
Backend / data to store per booking: handoff method, fee charged, zone, address (pickup or return), date, slot/window, phone, access notes. The fee must also appear on the Review step (step 5), in the confirmation email, and in whatever DJ uses to see bookings.

2. Pickup and shipping fees
   Pickup & Return costs $10–$25 depending on ZIP, and is free inside NYC on orders of $100 or more; Mail-In return shipping is $15, free on $100+. "Order total" means services + add-ons, before the fee.

Zone

How to detect (ZIP + state)

Fee

Orders $100+

Queens / Brooklyn

NY and ZIP starts 112, 110, 111, 113, 114, 116, or is 11004 / 11005

$10

Free

Manhattan / Bronx / Staten Island

NY and ZIP starts 100–104

$15

Free

Outside NYC (Long Island, Westchester, NJ, CT)

Any other NY ZIP, or state NJ / CT

$25

Full fee

Local Meetup

—

$0

—

Mail-In return shipping

Any US address

$15

Free

Pickup & Return is only offered in NY, NJ and CT. Anyone else should be directed to Mail-In.

Where the fee must appear

Booking Step 3 — on each option card (copy in section 1).
Booking order summary + Review step — as its own line item.
Services page — new "Pickup & Shipping" section with the table above in customer wording.
Homepage "Booking & Pricing" box — add: "Pickup from $10 · Free in NYC on orders $100+".
FAQ (homepage and Contact) — add the fee to "How do I get my sneakers to you?".
Bundle cards — add "Includes free NYC pickup" (every bundle is over $100).
Terms of Service PDF — DJ to add a line on fees and missed pickups. 3. Bundles
Replace the current three bundles (Revival $150, Restoration Trio $175, Collector's Triple $200) with the lineup below, in the booking page's 3-Pair Bundle tab and on the Services page.

Bundle

Price

Tagline

Includes

Value line

The Fresh Three

$135

Three pairs, fully refreshed.

Premium Clean on all 3 pairs · Suede fee waived · Typical turnaround about 72 hours

Worth $150–180 · Save up to $45

The Revival Pack — tag: BEST VALUE

$210

Bring back the bright.

Everything in The Fresh Three · Sole whitening (oxidation) on all 3 pairs · Typical turnaround 5–7 business days

Worth $270–300 · Save up to $90

The Collector's Triple

$265

For the pairs that matter most.

Everything in The Fresh Three · Midsole oxidation restoration on 2 pairs · Paint/dye touch-up on 1 pair · Priority turnaround: restorations typically done in 5 business days

Worth $330–360 · Save up to $95

Fall Boot Deal — tag: SEASONAL

$120

3 pairs of boots. Ends December 21.

UGGs, Timberlands, any boot type · Deep clean, stain lift, scuff repair, suede revival · We pick the right treatment after inspecting · Suede fee waived · Typical turnaround 3–7 business days

—

Show each card's "Includes" as 3–4 short bullets, not a dot-separated line.
Put the Fall Boot Deal at the top or in its own "Seasonal" group, and remove it after Dec 21. The homepage banner should say "3 Pairs for $120", not "3 Boots".
Add this under the bundle list: "Oxidation work covers light to moderate yellowing. Heavier yellowing is quoted after inspection, before any work begins. Add-ons like Lace Replacement can be added in the next step." 4. Bugs and functional fixes
Homepage service cards: "Learn more" on Cleaning, Restoration, Protection and Custom Work are plain <span class="landing-service-link"> elements, not links. Make them links to the matching section on /services.
Protection service: advertised on the homepage but not on /services or in booking. Either add it as a service or remove the card. The closest thing today is the $5 Waterproof Seal add-on.
Rush: the Contact FAQ says "Add Rush when you book", but there is no Rush option. Add it with a price (DJ to confirm), or remove the line.
Suede fee: the booking order summary shows "+$10 for Suede" as a note. When Material = Suede is selected on step 2, add $10 to the total.
Services page is missing items: add the add-ons (Lace Replacement $15, Premium Deodorizing $10, Waterproof Seal $5), the bundles (section 3), and Pickup & Shipping (section 2). The page's meta description already promises bundles and add-ons.
Contact page: "Send us a message", "Go to booking support" and "Start a conversation" don't link anywhere. Link them to the form with the matching topic preselected. Add a public email address and reply time (DJ to supply).
Gallery: the menu "Gallery" link, "View the gallery" and "View more" all point to the same homepage section. Build a /gallery page or remove "View more".
Booking photos: photo upload is required on step 2. Consider making it optional for Standard and Premium Cleans (DJ to decide). 5. Mobile layout fixes
Tested at 375 × 812. There's no horizontal scroll; these are the issues.

Cookie button: the floating round cookie-preferences button covers the "Book" tab in the bottom nav on every page. Move it up or left, or shrink it.
Duplicate Book buttons: on the homepage the sticky "Book Now" bar sits on top of the bottom nav, which also has "Book". Together they take about 15% of the screen. Keep one.
Boot special divider wrap: "BASIC CLEAN | BOOT RESTORATION | FALL FINISH" wraps so a line starts with "| FALL FINISH". Use a separator that wraps cleanly, or stack the items.
Stray text: a cut-off "n." appears at the left edge of the boot image on mobile.
Booking page gap: large empty space between the intro paragraph and the "SAME CULTURE. BRIGHTER DAYS." tag. 6. Copy and consistency changes
Where

Current

Change to

Sitewide (hero, booking, process, FAQ, contact)

"Local Drop-Off"

"Local Meetup" or "Pickup & Return", matching Step 3

About page eyebrow

ABOUT ATUNSE

ABOUT ATUNṢE

Homepage boot banner

START OF FALL SPECIAL · 3 BOOTS FOR $120

FALL SPECIAL · 3 PAIRS FOR $120

Services + booking prices

"From $70+", "Starting at $40+"

"From $70", "From $40"

Premium Clean card

4 bullets (looks like less than Standard)

Start with "Everything in Standard, plus:"

Process page, step 1

"get an instant estimate"

"see starting prices" (restoration is quoted after inspection)

About timeline

2014 → Brooklyn → Queens (no date) → 2019

Move "My Roots" first, or give it a year

Meta descriptions vs page titles

"RestoredByDJ cleans…" vs "Atunṣe — …"

One customer-facing name everywhere (DJ to pick)

Pages using "our team" / "our experts"

Mixed with "I'm DJ" on About

One voice throughout (DJ to pick)

Slogans

~6 variations

Keep 1–2 (DJ to pick)

Also:

Brand logos strip (Gucci, LV, Dior, Prada, Fendi, Balenciaga, McQueen, etc.): replace the logo images with a plain text list to avoid implying partnerships.
Testimonials: add 3–5 more (DJ to supply). Don't show the 4-star review first. 7. SEO, accessibility and social previews
Duplicate logo alt text: each brand logo is rendered twice (black + white for theme switching), both with the same alt, so screen readers read every brand twice. Set alt="" (or aria-hidden) on the inactive variant.
Social preview images: every page uses /images/og-default.jpg for og:image / twitter:image. Add page-specific 1200 × 630 images, at least for /services, /booking (bundles) and the boot special (/booking?bundle=fall-boots). DJ will supply or approve the images.
Services meta description: keep it, but make sure the page actually contains the bundles and add-ons it mentions (section 4).
