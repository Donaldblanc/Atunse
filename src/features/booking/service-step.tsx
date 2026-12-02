"use client";

import { useState } from "react";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { BUNDLE_OXIDATION_NOTE, catalogService, formatPrice, formatServicePrice, isSeasonalBundle, serviceNotes } from "@/features/orders/service-catalog";
import { bundleIncludesFreePickup, FREE_NYC_PICKUP_PERK } from "@/features/orders/handoff-fees";
import { useSiteData } from "./site-data-context";
import { SERVICES } from "@/features/landing/services";
import { ServiceRow } from "./service-row";
import type { BookingBundle } from "./services-data";

export function ServiceStep({
  isBundle,
  selectedServiceIds,
  onToggleService,
  selectedBundleId,
  onSelectBundle,
  onContinue,
}: {
  isBundle: boolean;
  selectedServiceIds: string[];
  onToggleService: (id: string) => void;
  selectedBundleId: string;
  onSelectBundle: (id: string) => void;
  onContinue: () => void;
}) {
  const { catalog, services: bookingServices, bundles, settings } = useSiteData();
  const [attempted, setAttempted] = useState(false);
  const canContinue = isBundle ? bundles.length > 0 : selectedServiceIds.length > 0;
  const showWarning = attempted && !canContinue;
  const seasonalBundles = bundles.filter(isSeasonalBundle);
  const regularBundles = bundles.filter((bundle) => !isSeasonalBundle(bundle));

  const bundleRow = (bundle: BookingBundle) => (
    <ServiceRow
      key={bundle.id}
      Icon={bundle.icon}
      name={bundle.name}
      badge={bundle.tag}
      subtitle={
        <>
          {bundle.tagline && <span className="booking-page-bundle-tagline">{bundle.tagline}</span>}
          <span className="booking-page-bundle-perks">
            {[...bundle.perks, ...(bundleIncludesFreePickup(bundle.priceCents, settings.allowLocalDropOff) ? [FREE_NYC_PICKUP_PERK] : [])].map((perk) => (
              <span className="booking-page-bundle-perk" key={perk}>
                {perk}
              </span>
            ))}
          </span>
          {bundle.valueLine && <span className="booking-page-bundle-value">{bundle.valueLine}</span>}
        </>
      }
      price={formatPrice(bundle.priceCents, false)}
      isActive={bundle.id === selectedBundleId}
      onClick={() => onSelectBundle(bundle.id)}
    />
  );

  return (
    <>
      <div className="booking-page-section-head">
        <h2>{isBundle ? "Choose a bundle." : "Choose your service(s)."}</h2>
        <p>
          {isBundle
            ? "Every bundle covers 3 pairs. Suede fee waived."
            : "Pick one cleaning tier, then add any restoration or custom work you need — those stack freely. Optional add-ons, like Lace Replacement, come next with your pair's details."}
        </p>
      </div>

      <div className="booking-page-service-list">
        {isBundle
          ? [
              ...(seasonalBundles.length > 0
                ? [
                    <p className="booking-page-service-group-label" key="seasonal-label">
                      Seasonal
                    </p>,
                    ...seasonalBundles.map(bundleRow),
                  ]
                : []),
              ...(seasonalBundles.length > 0 && regularBundles.length > 0 ? [<p className="booking-page-service-group-label" key="regular-label">All bundles</p>] : []),
              ...regularBundles.map(bundleRow),
            ]
          : SERVICES.flatMap((category) => {
              const services = bookingServices.filter((service) => service.category === category.id);
              if (services.length === 0) return [];
              // Cleaning is single-select (you'd never book both Standard
              // and Premium on the same pair); every other category stacks
              // freely, so it renders as a checkbox. Add-ons are picked per
              // pair on the Details step (PairForm), not here.
              const shape = category.id === "cleaning" ? "radio" : "checkbox";
              return [
                <p className="booking-page-service-group-label" key={category.id}>
                  {category.title}
                </p>,
                ...services.map((service) => (
                  <ServiceRow
                    key={service.id}
                    Icon={service.icon}
                    name={service.name}
                    subtitle={service.description}
                    price={formatServicePrice(catalogService(catalog, service.id))}
                    priceNote={serviceNotes(catalogService(catalog, service.id)).join(" · ") || undefined}
                    badge={service.badge}
                    shape={shape}
                    isActive={selectedServiceIds.includes(service.id)}
                    onClick={() => onToggleService(service.id)}
                  />
                )),
              ];
            })}
      </div>

      {isBundle && (
        <p className="booking-page-bundle-note">
          {BUNDLE_OXIDATION_NOTE} Add-ons like Lace Replacement can be added in the next step.
        </p>
      )}

      <button
        type="button"
        className="landing-btn-primary booking-page-continue-btn"
        onClick={() => {
          if (!canContinue) {
            setAttempted(true);
            return;
          }
          onContinue();
        }}
        aria-describedby={showWarning ? "service-step-warning" : undefined}
      >
        Continue
        <ArrowRight size={14} aria-hidden="true" />
      </button>
      {/* Always in the page, so screen readers announce the warning when it appears. */}
      <p className="booking-page-form-warning" id="service-step-warning" role="status" aria-live="polite">
        {showWarning && (
          <>
            <TriangleAlert size={14} aria-hidden="true" />
            Select at least one service to continue.
          </>
        )}
      </p>
    </>
  );
}
