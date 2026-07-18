import { describe, expect, it } from "vitest";
import { launchGateError } from "./launch.js";

describe("launchGateError", () => {
  it("opens a launch gate only for the exact lowercase string true", async () => {
    const options = {
      flag: "LAUNCH_PROMOTIONS_ENABLED",
      code: "PROMOTIONS_DISABLED",
      message: "Promotions are not available yet.",
    };

    expect(launchGateError({ LAUNCH_PROMOTIONS_ENABLED: "true" }, options)).toBeNull();

    for (const value of [undefined, false, true, "TRUE", " true", "false"]) {
      const response = launchGateError({ LAUNCH_PROMOTIONS_ENABLED: value }, options);
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
      await expect(response.json()).resolves.toMatchObject({
        error: { code: "PROMOTIONS_DISABLED", message: "Promotions are not available yet." },
      });
    }
  });
});
