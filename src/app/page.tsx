import Link from "next/link";
import { CalendarDays, Clock, Hand, MapPin, Truck } from "lucide-react";
import { pageMetadata } from "@/shared/site/page-metadata";
import "@/styles/landing-theme.css";
import { beforeAfterImages, HERO_IMAGE, getGalleryImageUrl } from "@/features/landing/gallery";
import { SERVICES } from "@/features/landing/services";
import { ArrowIcon } from "@/features/landing/arrow-icon";
import { BookRestorationCta } from "@/features/landing/book-restoration-cta";
import { BeforeAfterCarousel } from "@/features/landing/before-after-carousel";
import { BookingPanel } from "@/features/landing/booking-panel";
import { FaqAccordion } from "@/features/landing/faq-accordion";
import { ReviewsCarousel } from "@/features/landing/reviews-carousel";
import { BrandMarquee } from "@/features/landing/brand-marquee";
import { SiteNav } from "@/features/landing/site-nav";
import { SiteFooter } from "@/features/landing/site-footer";
import { MobileTabBar } from "@/features/landing/mobile-tabbar";
import { MobileBookBar } from "@/features/landing/mobile-book-bar";
import { findBundle, isBundleAvailable, startingPrice } from "@/features/orders/service-catalog";
import { lastShopDayBefore } from "@/features/orders/calendar-date";
import { Money } from "@/shared/money/money";
import { loadCatalog } from "@/features/services/site-catalog";
import { loadSiteSettings } from "@/features/settings/site-settings";

// Customer-facing landing page. Light (default) + dark theme via
// data-theme on #landing-root (src/styles/landing-theme.css), toggled by
// ThemeToggle (adopts system preference on mount, then remembers a manual
// choice, inside SiteNav). Order submission isn't built yet — CTAs that
// don't have a real destination route to /coming-soon instead of a dead
// "#" (docs/TODO.md), matching ADR-0005/SPEC.md's Phase 1 status.

const FAQS = [
  {
    question: "How does the process work?",
    answer:
      "Book a Local Drop-Off or ship us your sneakers. Cleaning is priced upfront; for restoration or custom work, we send a quote after inspecting your pair, and once approved our team gets to work.",
  },
  {
    question: "How long does restoration take?",
    answer: "Restorations usually take 5–10 business days, depending on the service and current order volume. Timelines are estimates.",
  },
  {
    question: "How do I get my sneakers to you?",
    answer:
      "In the NY/NJ/CT area, book a Local Drop-Off: DJ collects them from your address and drops them back off when they're done. Anywhere else in the US, choose Mail-In: we'll email you where to send them, and ship them back when they're done.",
  },
  {
    question: "What if I'm not happy with the results?",
    answer:
      "Contact us as soon as your pair is back, with your order reference and photos, and we'll look into it. Results vary with each pair's age and condition; our Terms of Service & Restoration Agreement explains how we handle concerns.",
  },
];

const REVIEWS = [
  {
    stars: 5,
    quote: "Fast turnaround, amazing results, and great communication. Highly recommend Atunṣe!",
    name: "Jasmine T.",
    loc: "Newark, NJ",
    initials: "JT",
  },
  {
    stars: 5,
    quote: "My Jordan 1s came back looking brand new. DJ walked me through everything before he started.",
    name: "Marcus O.",
    loc: "Brooklyn, NY",
    initials: "MO",
  },
  {
    stars: 5,
    quote: "Sent in a pair I thought were done for. Got them back like they just came out of the box.",
    name: "Priya R.",
    loc: "Jersey City, NJ",
    initials: "PR",
  },
  {
    stars: 4,
    quote: "Great work on a tough yellowing job. Took a little longer than expected but worth the wait.",
    name: "Aaron K.",
    loc: "Queens, NY",
    initials: "AK",
  },
  {
    stars: 5,
    quote: "Booking was easy and the updates along the way made me trust the process. Will be back.",
    name: "Devon L.",
    loc: "Newark, NJ",
    initials: "DL",
  },
  {
    stars: 5,
    quote: "Best sneaker restoration in the city, hands down. Attention to detail is unmatched.",
    name: "Sofia M.",
    loc: "Manhattan, NY",
    initials: "SM",
  },
];

// The page is static, so it's re-rendered hourly: that's how the Fall
// Special banner disappears after its end date (the server also refuses
// the booking, so a stale page can't sell an expired promotion). An admin
// save in Services & Pricing or Settings revalidates it at once.
export const revalidate = 3600;

export const metadata = pageMetadata({
  title: "Atunṣe — Sneaker Cleaning & Restoration in New York",
  description:
    "RestoredByDJ cleans and restores sneakers by hand in New York. Book online, hand over your pair by Local Drop-Off in NY/NJ/CT or Mail-In, and get it back fresh.",
  path: "/",
});

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** The last day a promotion can be booked, as "December 21st" (endsAt is exclusive, New York time). */
function lastDayLabel(endsAt: string): string {
  const [, month, day] = lastShopDayBefore(new Date(endsAt)).split("-").map(Number);
  const suffix = day! % 10 === 1 && day !== 11 ? "st" : day! % 10 === 2 && day !== 12 ? "nd" : day! % 10 === 3 && day !== 13 ? "rd" : "th";
  return `${MONTHS[month! - 1]} ${day}${suffix}`;
}

export default async function HomePage() {
  const [catalog, settings] = await Promise.all([loadCatalog(), loadSiteSettings()]);
  const fallBoots = findBundle(catalog, "fall-boots");
  const fallPromoOpen = fallBoots !== null && fallBoots.active && isBundleAvailable(fallBoots, new Date());
  return (
    <div className="landing" id="landing-root">
      <SiteNav />
      <main id="main-content" tabIndex={-1}>

      <div className="landing-hero">
        <div>
          <p className="landing-eyebrow">CLEAN / RESTORE / PROTECT</p>
          <h1>
            RESTORE WHAT
            <br />
            MOVES YOU.
          </h1>
          <p className="landing-lede">
            NYC-based sneaker cleaning, restoration and protection, with Local Drop-Off across NY / NJ / CT and
            mail-in nationwide. Keep your favorite pairs in rotation &mdash; longer.
          </p>
          <div className="landing-cta-row">
            <BookRestorationCta topCta />
            <a className="landing-link-arrow" href="#gallery">
              View the gallery
              <ArrowIcon size={13} strokeWidth={26} />
            </a>
          </div>
        </div>
        <div className="landing-hero-figure">
          <div className="landing-hero-figure-inner">
            {/* eslint-disable-next-line @next/next/no-img-element -- external/S3-resolved URL, not a static import next/image can optimize */}
            <img src={getGalleryImageUrl(HERO_IMAGE.key)} alt={HERO_IMAGE.alt} />
            <div className="landing-hero-note">
              SAME PAIR.
              <br />
              NEW ENERGY.
            </div>
          </div>
        </div>
      </div>

      <div className="landing-trust">
        <div className="landing-trust-item">
          <Clock className="landing-trust-icon" size={18} aria-hidden="true" />
          <span>
            <strong>~72-HOUR</strong>
            <br />
            Typical turnaround
          </span>
        </div>
        <div className="landing-trust-item">
          <MapPin className="landing-trust-icon" size={18} aria-hidden="true" />
          <span>
            <strong>NY / NJ / CT</strong>
            <br />
            Local Drop-Off
          </span>
        </div>
        <div className="landing-trust-item">
          <Truck className="landing-trust-icon" size={18} aria-hidden="true" />
          <span>
            <strong>NATIONWIDE</strong>
            <br />
            Mail-in service
          </span>
        </div>
        <div className="landing-trust-badges">
          <span className="landing-trust-label">BRANDS WE RESTORE</span>
          <BrandMarquee />
        </div>
      </div>

      {fallPromoOpen && (
        <section className="landing-promo" aria-labelledby="fall-promo-title">
          <div className="landing-promo-card">
            <div className="landing-promo-copy">
              <p className="landing-eyebrow">START OF FALL SPECIAL</p>
              <h2 id="fall-promo-title">Premium Boot Care</h2>
              <p className="landing-promo-price">
                3 BOOTS
                <br />
                FOR {Money.fromCents(fallBoots.priceCents).format()}
              </p>
              <p className="landing-promo-sub">UGGs. Timberlands. Any boot type. Any condition.</p>
              <p className="landing-promo-tiers">
                <strong>BASIC CLEAN</strong> <span aria-hidden="true">|</span> <strong>BOOT RESTORATION</strong>{" "}
                <span aria-hidden="true">|</span> <strong>FALL FINISH</strong>
                <small>DEEP CLEAN · STAIN LIFT · SCUFF REPAIR · SUEDE REVIVAL</small>
              </p>
              <Link className="landing-btn-primary" href="/booking?bundle=fall-boots">
                Book Fall Special
                <ArrowIcon />
              </Link>
            </div>
            <div className="landing-promo-figure">
              {/* eslint-disable-next-line @next/next/no-img-element -- static promo art, decorative */}
              <img src="/images/landing/fall-boots.png" alt="Tan Timberland, UGG and black leather boots among fall leaves" />
            </div>
          </div>
          <ul className="landing-promo-facts">
            <li>
              <CalendarDays size={28} aria-hidden="true" />
              <span>
                <strong>Promotion Ends</strong>
                <b>{fallBoots.endsAt ? lastDayLabel(fallBoots.endsAt) : "Limited time"}</b>
                Lock in your deal before the deadline.
              </span>
            </li>
            <li>
              <Clock size={28} aria-hidden="true" />
              <span>
                <strong>Typical Turnaround</strong>
                <b>3 – 7 Business Days</b>
                Estimated; we confirm after inspection.
              </span>
            </li>
            <li>
              <Hand size={28} aria-hidden="true" />
              <span>
                <strong>All Work Done By Hand</strong>
                Quality care. Every time.
              </span>
            </li>
          </ul>
        </section>
      )}

      <div className="landing-section-head" id="services">
        <div>
          <h2>Our Services</h2>
          <p>Everything your sneakers need. Thoughtful care, proven results.</p>
        </div>
        <Link className="landing-link-arrow" href="/services">
          View all services
          <ArrowIcon size={13} strokeWidth={26} />
        </Link>
      </div>
      <div className="landing-services">
        {SERVICES.map((service) => (
          <div className="landing-service-card" key={service.id}>
            <div className="landing-service-photo-wrap">
              <div className="landing-service-photo">
                {/* eslint-disable-next-line @next/next/no-img-element -- external/S3-resolved URL, not a static import next/image can optimize */}
                <img src={getGalleryImageUrl(service.image.key)} alt={service.image.alt} />
              </div>
              <div className="landing-service-badge" aria-hidden="true">
                <service.icon size={16} aria-hidden="true" />
              </div>
            </div>
            <div className="landing-service-body">
              <h3>{service.title}</h3>
              <p>{service.description}</p>
              <Link className="landing-service-link" href={`/services#${service.anchor}`}>
                Learn more
                <ArrowIcon size={11} strokeWidth={28} />
              </Link>
            </div>
          </div>
        ))}
      </div>

      <div className="landing-ba-band" id="gallery">
        <BeforeAfterCarousel images={beforeAfterImages(catalog)} />
      </div>

      <div className="landing-lower">
        <ReviewsCarousel reviews={REVIEWS} />

        <FaqAccordion faqs={FAQS} id="faq" />

        <BookingPanel fromPrice={startingPrice(catalog)} enabled={{ PICKUP: settings.allowLocalDropOff, MEETUP: settings.allowLocalMeetup, MAIL_IN: settings.allowMailIn }} />
      </div>

      <div className="landing-cta-banner">
        <h2>
          SNEAKER CARE FOR
          <br />A BRIGHTER TOMORROW.
        </h2>
        <div className="landing-cta-banner-tag">
          SAME CULTURE.
          <br />
          LONGER MILES.
        </div>
      </div>

      </main>

      <SiteFooter />
      <MobileBookBar />
      <MobileTabBar />
    </div>
  );
}
