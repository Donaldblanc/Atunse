import { BRAND_NAMES } from "./brand-logos";

// Scrolling brand-name row. No client-side JS needed: the loop is a pure CSS animation.
export function BrandMarquee() {
  const doubled = [...BRAND_NAMES, ...BRAND_NAMES];

  return (
    <div className="landing-trust-marquee">
      {/* The second copy only makes the loop seamless: hidden from screen readers so each brand is read once. */}
      <div className="landing-trust-marquee-track">
        {doubled.map((name, i) => (
          <span className="landing-trust-wordmark" key={`${name}-${i}`} aria-hidden={i >= BRAND_NAMES.length || undefined}>
            {name}
          </span>
        ))}
      </div>
    </div>
  );
}
