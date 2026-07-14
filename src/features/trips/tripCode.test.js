import { describe, expect, it } from "vitest";
import { canOpenTripCode } from "./tripCode.js";

describe("trip-code eligibility", () => {
  it("allows the three-character DEV smoke-test code", () => {
    expect(canOpenTripCode("DEV")).toBe(true);
    expect(canOpenTripCode("dev")).toBe(true);
  });

  it("rejects other short or malformed codes", () => {
    expect(canOpenTripCode("ABC")).toBe(false);
    expect(canOpenTripCode("A-C D")).toBe(false);
  });

  it("allows normal shared-trip codes", () => {
    expect(canOpenTripCode("KX7Q2M")).toBe(true);
    expect(canOpenTripCode("ABCD")).toBe(true);
  });
});
