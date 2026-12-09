import { describe, expect, it } from "vitest";
import { computeFitScale, FIT_MAX_SCALE, FIT_MIN_SCALE } from "../src/lib/sandbox-scale";

describe("computeFitScale", () => {
  it("zooms micro-components such as switches without exceeding max scale", () => {
    const scale = computeFitScale(52, 30);
    expect(scale).toBe(FIT_MAX_SCALE);
  });

  it("frames small buttons and medium cards proportionally without bloating", () => {
    const buttonScale = computeFitScale(195, 44);
    expect(buttonScale).toBeGreaterThan(3);
    expect(buttonScale).toBeLessThan(4);

    const cardScale = computeFitScale(380, 210);
    expect(cardScale).toBeGreaterThan(1.5);
    expect(cardScale).toBeLessThan(2.2);
  });

  it("keeps medium-large sections at natural 1.0 scale", () => {
    expect(computeFitScale(1024, 420)).toBe(1);
    expect(computeFitScale(900, 500)).toBe(1);
  });

  it("shrinks tall or oversized components smoothly with safe margins", () => {
    const heroScale = computeFitScale(832, 800);
    expect(heroScale).toBeCloseTo(0.82, 2);

    const dashboardScale = computeFitScale(1600, 1000);
    expect(dashboardScale).toBeLessThan(0.7);
    expect(dashboardScale).toBeGreaterThanOrEqual(FIT_MIN_SCALE);
  });

  it("clamps extremely large components at the minimum safe scale", () => {
    expect(computeFitScale(5000, 4000)).toBe(FIT_MIN_SCALE);
  });

  it("falls back safely to 1 for zero or invalid dimensions", () => {
    expect(computeFitScale(0, 40)).toBe(1);
    expect(computeFitScale(100, -10)).toBe(1);
    expect(computeFitScale(Number.NaN, 100)).toBe(1);
  });
});
