import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NAV_LINKS } from "./nav-links";
import { PROCESS_HERO_IMAGE, PROCESS_STEPS } from "./process";

const LANDING_DIR = path.join(process.cwd(), "public/images/landing");

describe("process page", () => {
  it("has its photos", () => {
    for (const { key } of [PROCESS_HERO_IMAGE, ...PROCESS_STEPS.map((step) => step.image)]) {
      expect(existsSync(path.join(LANDING_DIR, key)), key).toBe(true);
    }
  });

  it("offers Pickup & Return and Mail-In, and never says pickup otherwise or asks customers to come in", () => {
    const copy = PROCESS_STEPS.map((step) => `${step.title} ${step.description}`).join(" ");
    expect(copy.replace(/Pickup & Return/g, "")).not.toMatch(/pick[\s-]?up|our store/i);
    expect(copy).toMatch(/Pickup & Return/);
    expect(copy).toMatch(/mail[\s-]in/i);
  });

  it("is linked from the nav", () => {
    expect(NAV_LINKS.find((link) => link.label === "Process")?.href).toBe("/process");
  });
});
