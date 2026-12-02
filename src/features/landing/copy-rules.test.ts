import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CONTEXT.md: the Fulfillment Methods are Local Meetup, Pickup & Return (DJ
// collects the pair and drops it back off) and Mail-In. "Local Drop-Off" is
// the retired name for Pickup & Return (ADR-0018). Customers never bring sneakers
// in, and Mail-In customers arrange their own shipping (ADR-0010, no
// labels). Customer-facing copy on the marketing pages and in the booking
// flow must never promise otherwise. Nor does the copy
// guarantee results, safety or timing: the Terms of Service & Restoration
// Agreement says results aren't guaranteed and turnaround times are
// estimates, and nothing on the site may contradict it. Code comments are
// skipped: they may name what doesn't exist.
const FORBIDDEN = [
  /\bdropped off a pair|drop (it|them|your pair) off at|bring (it|them|your pair) (in|to us)/i,
  /prepaid/i,
  /shipping label/i,
  /mail-in label/i,
  /walk[\s-]?in/i,
  /in[\s-]person/i,
  /\bstudio\b/i,
  // No guarantees.
  /guarantee/i,
  /warrant(y|ies)/i,
  /make it right/i,
  /no extra cost/i,
  /money[\s-]back/i,
  /satisfaction/i,
  /no surprises/i,
  /material[\s-]safe|\bsafe for\b/i,
  /like[\s-]new|good as new/i,
  /\bready in\b/i,
  /\d+[\s-]hour turnaround/i,
  /cuts .*turnaround/i,
];

const ROOT = process.cwd();
const DIRS = ["src/app", "src/features/landing", "src/features/booking", "src/features/contact"];

function sourceFiles(dir: string): string[] {
  if (!existsSync(path.join(ROOT, dir))) return []; // e.g. a feature not on this branch yet
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /\.(tsx?|ts)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name));
}

/** The file without its // and /* *\/ comments (JSX {/* *\/} comments included). */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

describe("customer-facing copy", () => {
  const files = DIRS.flatMap(sourceFiles);

  it("finds the pages to check", () => {
    expect(files.some((f) => f.endsWith(path.join("src", "app", "page.tsx")))).toBe(true);
  });

  // "Pickup" is a code name (FulfillmentMethod "PICKUP", pickupDate…), so this
  // checks text customers read (string literals and JSX text, plus server
  // messages and emails in features/orders), not identifiers. The client's
  // own wording is allowed (ADR-0018): "Pickup & Return" (the label) and the
  // handoff-fee phrases ("free pickup", "Pickup from $10", "Pickup date & window").
  // Any other use of the word is still banned.
  const ALLOWED = /pickup & return|free (nyc )?pickup\b|pickup from \$|pickup date & window/gi;
  const flagged = (text: string) => /\bpick[\s-]?ups?\b/i.test(text.replace(/\$\{[^}]*\}/g, "$$0").replace(ALLOWED, "")) && (/\s/.test(text) || text === "Pickup");

  it("flags other pickup wording but not the allowed phrases", () => {
    for (const bad of ["Choose a pickup date", "pickup service", "Pickup window"]) expect(flagged(bad)).toBe(true);
    for (const ok of ["Pickup & Return", "Includes free NYC pickup", "Pickup date & window", "Free pickup & return", "Pickup from $10"]) expect(flagged(ok)).toBe(false);
  });

  it("says pickup to customers only as Pickup & Return", () => {
    const TEXT = /"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`]*)`|>([^<>{}"'();=]+)</g; // JSX text never holds code punctuation
    const offenders = [...DIRS, "src/features/orders"].flatMap(sourceFiles).flatMap((file) =>
      [...withoutComments(readFileSync(file, "utf8")).matchAll(TEXT)]
        .map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim())
        .filter(flagged)
        .map((text) => `${path.relative(ROOT, file)}: ${text.slice(0, 80)}`),
    );
    expect(offenders).toEqual([]);
  });

  // The retired name: customers read Pickup & Return now.
  const retiredName = (text: string) => /local drop[\s-]?off/i.test(text);

  it("flags the retired Local Drop-Off name", () => {
    for (const bad of ["Book a Local Drop-Off", "local drop off in NJ"]) expect(retiredName(bad)).toBe(true);
    for (const ok of ["Pickup & Return", "Ready for Drop-Off/Shipping"]) expect(retiredName(ok)).toBe(false);
  });

  it("never calls Pickup & Return by its retired name", () => {
    const TEXT = /"([^"\\\n]*)"|'([^'\\\n]*)'|`([^`]*)`|>([^<>{}"'();=]+)</g;
    const offenders = [...DIRS, "src/features/orders"].flatMap(sourceFiles).flatMap((file) =>
      [...withoutComments(readFileSync(file, "utf8")).matchAll(TEXT)]
        .map((m) => (m[1] ?? m[2] ?? m[3] ?? m[4] ?? "").trim())
        .filter(retiredName)
        .map((text) => `${path.relative(ROOT, file)}: ${text.slice(0, 80)}`),
    );
    expect(offenders).toEqual([]);
  });

  it.each(FORBIDDEN.map((pattern) => [String(pattern), pattern] as const))("never says %s", (_label, pattern) => {
    const offenders = files.filter((file) => pattern.test(withoutComments(readFileSync(file, "utf8"))));
    expect(offenders.map((file) => path.relative(ROOT, file))).toEqual([]);
  });
});
