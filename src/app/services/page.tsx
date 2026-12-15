import Link from "next/link";
import { Check, Clock, Palette, Sparkles, Wrench } from "lucide-react";
import { pageMetadata } from "@/shared/site/page-metadata";
import "@/styles/landing-theme.css";
import { SiteNav } from "@/features/landing/site-nav";
import { SiteFooter } from "@/features/landing/site-footer";
import { MobileTabBar } from "@/features/landing/mobile-tabbar";
import { BookRestorationCta } from "@/features/landing/book-restoration-cta";
import { ArrowIcon } from "@/features/landing/arrow-icon";
import { addOnServices, BUNDLE_OXIDATION_NOTE, findService, formatFromPrice, formatPrice, formatServicePrice, isBundleAvailable, isSeasonalBundle, suedeFeeNote, type Catalog, type CatalogBundle, type CatalogService } from "@/features/orders/service-catalog";
import { loadCatalog } from "@/features/services/site-catalog";
import { loadSiteSettings } from "@/features/settings/site-settings";
import { bundleIncludesFreePickup, FREE_HANDOFF_THRESHOLD_CENTS, FREE_NYC_PICKUP_PERK } from "@/features/orders/handoff-fees";
import { pickupShippingRows } from "@/features/landing/pickup-shipping";
import { Money } from "@/shared/money/money";

export const metadata = pageMetadata({
  title: "Services & Pricing — Atunṣe",
  description:
    "Sneaker cleaning, restoration and custom work with published prices: Standard and Premium Clean, sole and midsole restoration, add-ons and three-pair bundles.",
  path: "/services",
});

// Every price on this page comes from the catalog the owner edits in admin,
// the same one the booking flow and the server's estimate use. A Service
// that's switched off isn't listed. Checklists and titles are page copy.

/** The active Service with this id, or null when it's missing or switched off. */
function activeService(catalog: Catalog, id: string): CatalogService | null {
  const service = findService(catalog, id);
  return service?.active ? service : null;
}

const CLEANING_COPY = {
  standard: {
    checklist: [
      "Laces detached & scrubbed clean",
      "Uppers thoroughly deep-cleaned",
      "Midsole & outsole treated",
      "Interior fully sanitized",
      "Freshened & deodorized",
      "Finished with Crep Protection Shoe Deodorizer & Protection Spray",
    ],
    cta: "Book Standard Clean",
    badge: undefined as string | undefined,
  },
  premium: {
    checklist: [
      "Everything in Standard, plus:",
      "Targeted stain treatment",
      "Careful handling of premium materials",
      "Detailed & meticulous finishing",
      "Extra care for designer & luxury pairs",
    ],
    cta: "Book Premium Clean",
    badge: "MOST POPULAR" as string | undefined,
  },
};

function cleaningPlans(catalog: Catalog) {
  return (Object.keys(CLEANING_COPY) as (keyof typeof CLEANING_COPY)[]).flatMap((serviceId) => {
    const service = activeService(catalog, serviceId);
    if (!service) return [];
    return [
      {
        serviceId,
        label: service.name.toUpperCase(),
        price: formatServicePrice(service),
        priceNote: service.suedeFeeCents > 0 ? suedeFeeNote(service.suedeFeeCents, false) : undefined,
        description: service.description,
        ...CLEANING_COPY[serviceId],
      },
    ];
  });
}

function restorationServices(catalog: Catalog) {
  const oxidation = activeService(catalog, "oxidation");
  const painting = activeService(catalog, "painting");
  const reglue = activeService(catalog, "reglue");
  return [
    ...(oxidation
      ? [
          {
            icon: Sparkles,
            title: oxidation.name.toUpperCase(),
            description: oxidation.description,
            price: undefined as string | undefined,
            subitems: [
              { label: (oxidation.minimumLabel ?? "From").toUpperCase(), price: `From ${formatFromPrice(oxidation.baseCents)}` },
              ...(oxidation.alsoFrom ?? []).map((part) => ({ label: part.label.toUpperCase(), price: `From ${formatFromPrice(part.cents)}` })),
            ],
          },
        ]
      : []),
    ...(painting
      ? [{ icon: Palette, title: painting.name.toUpperCase(), description: painting.description, price: formatFromPrice(painting.baseCents), subitems: undefined }]
      : []),
    ...(reglue ? [{ icon: Wrench, title: reglue.name.toUpperCase(), description: reglue.description, price: formatFromPrice(reglue.baseCents), subitems: undefined }] : []),
  ];
}

/** The Bundles on sale now (active, not ended): the seasonal promotion first, as on the booking page. */
function listedBundles(catalog: Catalog, now: Date): CatalogBundle[] {
  const open = catalog.bundles.filter((bundle) => bundle.active && isBundleAvailable(bundle, now));
  return [...open.filter(isSeasonalBundle), ...open.filter((bundle) => !isSeasonalBundle(bundle))];
}

// A safety net: an admin save revalidates the site at once; this catches anything that changed another way.
export const revalidate = 3600;

export default async function ServicesPage() {
  const [catalog, settings] = await Promise.all([loadCatalog(), loadSiteSettings()]);
  const CLEANING_PLANS = cleaningPlans(catalog);
  const RESTORATION_SERVICES = restorationServices(catalog);
  const ADD_ONS = addOnServices(catalog).filter((service) => service.active);
  const BUNDLES = listedBundles(catalog, new Date());
  const HANDOFF_ROWS = pickupShippingRows(settings);
  const threshold = Money.fromCents(FREE_HANDOFF_THRESHOLD_CENTS).format();
  return (
    <div className="landing" id="landing-root">
      <SiteNav active="services" />
      <main id="main-content" tabIndex={-1}>

      <div className="services-page-hero">
        <div>
          <p className="landing-eyebrow">PRICING</p>
          <h1>
            Complete Sneaker Care.
            <span>Made Right Again.</span>
          </h1>
          <p className="landing-lede">
            From everyday cleaning to full restorations, we help bring new life to the sneakers you love.
          </p>
          <div className="landing-cta-row">
            <BookRestorationCta topCta />
            <Link className="services-page-btn-outline" href="/process">
              See our process
              <ArrowIcon />
            </Link>
          </div>
        </div>
        <div className="services-page-mark">
          <span className="services-page-mark-rule" />
          <div className="services-page-mark-list">
            <span>CLEAN</span>
            <span>RESTORE</span>
            <span>PROTECT</span>
            <span>REPEAT</span>
            <div className="services-page-mark-rule-bottom" />
          </div>
        </div>
      </div>

      <div className="services-page-divider" />

      <div className="services-page-section-head" id="cleaning">
        <p className="landing-eyebrow">CLEANING SERVICES</p>
        <h2>Sneaker cleaning pricing.</h2>
        <p>Two levels of care. The same attention to detail.</p>
        <span className="services-page-turnaround-badge">
          <Clock size={13} aria-hidden="true" />
          Typically 72 hours
        </span>
      </div>
      <div className="services-page-grid">
        {CLEANING_PLANS.map((plan) => (
          <div className="services-page-card" key={plan.label}>
            {plan.badge && <span className="services-page-badge">{plan.badge}</span>}
            <p className="services-page-card-label">{plan.label}</p>
            <div className="services-page-price">{plan.price}</div>
            <p className="services-page-price-note">{plan.priceNote}</p>
            <div className="services-page-rule" />
            <p className="services-page-desc">{plan.description}</p>
            <div className="services-page-checklist">
              {plan.checklist.map((item) => (
                <div className="services-page-check-item" key={item}>
                  <Check className="services-page-check-icon" size={16} aria-hidden="true" />
                  {item}
                </div>
              ))}
            </div>
            <Link className="landing-btn-primary" href={`/booking?service=${plan.serviceId}`}>
              {plan.cta}
              <ArrowIcon />
            </Link>
          </div>
        ))}
      </div>

      <div className="services-page-restoration-head" id="restoration">
        <p className="eyebrow-label">RESTORATION SERVICES</p>
        <p className="sub">Specialized care for worn, yellowed, or damaged pairs.</p>
        <span className="services-page-turnaround-badge">
          <Clock size={13} aria-hidden="true" />
          Typically 5&ndash;10 business days
        </span>
      </div>
      <div className="services-page-restoration-grid">
        {RESTORATION_SERVICES.map((service) => {
          const Icon = service.icon;
          return (
            <div className="services-page-restoration-card" key={service.title}>
              <div className="services-page-restoration-icon" aria-hidden="true">
                <Icon size={30} />
              </div>
              <p className="services-page-restoration-title">{service.title}</p>
              {service.price && (
                <p className="services-page-restoration-price">
                  Starting at <strong>{service.price}</strong>
                </p>
              )}
              <p className="services-page-restoration-desc">{service.description}</p>
              {service.subitems && (
                <>
                  <div className="services-page-restoration-rule" />
                  <div className="services-page-restoration-subgrid">
                    {service.subitems.map((sub) => (
                      <div key={sub.label}>
                        <p className="services-page-restoration-subitem-label">{sub.label}</p>
                        <p className="services-page-restoration-subitem-price">{sub.price}</p>
                        <p className="services-page-restoration-subitem-caption">Price depends on level of yellowing</p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {ADD_ONS.length > 0 && (
        <>
          <div className="services-page-restoration-head" id="add-ons">
            <p className="eyebrow-label">ADD-ONS</p>
            <p className="sub">Optional extras on any pair. Protection spray is already part of every clean.</p>
          </div>
          <div className="services-page-restoration-grid">
            {ADD_ONS.map((service) => (
              <div className="services-page-restoration-card" key={service.id}>
                <p className="services-page-restoration-title">{service.name.toUpperCase()}</p>
                <p className="services-page-restoration-price">
                  <strong>{formatServicePrice(service)}</strong>
                </p>
                <p className="services-page-restoration-desc">{service.description}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {BUNDLES.length > 0 && (
        <>
          <div className="services-page-section-head" id="bundles">
            <p className="landing-eyebrow">3-PAIR BUNDLES</p>
            <h2>Three pairs, one price.</h2>
            <p>Every bundle covers 3 pairs. Suede fee waived.</p>
          </div>
          <div className="services-page-grid">
            {BUNDLES.map((bundle) => (
              <div className="services-page-card" key={bundle.id}>
                {(bundle.tag ?? (isSeasonalBundle(bundle) ? "SEASONAL" : undefined)) && (
                  <span className="services-page-badge">{bundle.tag ?? "SEASONAL"}</span>
                )}
                <p className="services-page-card-label">{bundle.name.toUpperCase()}</p>
                <div className="services-page-price">{formatPrice(bundle.priceCents, false)}</div>
                {bundle.valueLine && <p className="services-page-price-note">{bundle.valueLine}</p>}
                {bundle.tagline && <p className="services-page-desc services-page-bundle-tagline">{bundle.tagline}</p>}
                <div className="services-page-checklist">
                  {[...bundle.perks, ...(bundleIncludesFreePickup(bundle.priceCents, settings.allowLocalDropOff) ? [FREE_NYC_PICKUP_PERK] : [])].map((perk) => (
                    <div className="services-page-check-item" key={perk}>
                      <Check className="services-page-check-icon" size={16} aria-hidden="true" />
                      {perk}
                    </div>
                  ))}
                </div>
                <Link className="landing-btn-primary" href={`/booking?bundle=${bundle.id}`}>
                  Book this bundle
                  <ArrowIcon />
                </Link>
              </div>
            ))}
          </div>
          <p className="services-page-bundle-note">{BUNDLE_OXIDATION_NOTE} Add-ons like Lace Replacement can be added in the next step.</p>
        </>
      )}

      {HANDOFF_ROWS.length > 0 && (
        <>
          <div className="services-page-section-head" id="pickup-shipping">
            <p className="landing-eyebrow">PICKUP &amp; SHIPPING</p>
            <h2>Getting your pair to us and back.</h2>
            <p>Choose a Local Meetup, Pickup &amp; Return, or Mail-In when you book.</p>
          </div>
          <div className="services-page-handoff">
            <table className="services-page-handoff-table">
              <thead>
                <tr>
                  <th scope="col">Option</th>
                  <th scope="col">Fee</th>
                  <th scope="col">Orders {threshold}+</th>
                </tr>
              </thead>
              <tbody>
                {HANDOFF_ROWS.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    <td data-label="Fee">{row.fee}</td>
                    <td data-label={`Orders ${threshold}+`}>{row.atThreshold}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="services-page-handoff-note">
              Pickup &amp; Return is offered in NY, NJ and CT; everywhere else, choose Mail-In. Order total means services and add-ons, before the fee.
            </p>
          </div>
        </>
      )}

      <div className="landing-about-cta">
        <div>
          <p className="landing-eyebrow">READY TO RESTORE?</p>
          <h2>Give Your Sneakers a Second Life.</h2>
          <p>Book a restoration today and let&rsquo;s bring back the feeling.</p>
          <BookRestorationCta />
        </div>
        <div className="landing-about-cta-tagline">
          <span className="rule" />
          <div className="landing-about-cta-tagline-text">
            <div>
              SAME
              <br />
              CULTURE.
              <br />
              BRIGHTER
              <br />
              DAYS.
            </div>
            <div className="landing-about-cta-tagline-rule-bottom" />
          </div>
        </div>
      </div>

      </main>

      <SiteFooter active="services" />
      <MobileTabBar />
    </div>
  );
}
