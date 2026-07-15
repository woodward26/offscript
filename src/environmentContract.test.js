import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const packageJson = JSON.parse(readFileSync("package.json", "utf8"));
const readme = readFileSync("README.md", "utf8");

describe("environment contract", () => {
  it("requires Node 22 or newer in package metadata and setup documentation", () => {
    expect(packageJson.engines?.node).toBe(">=22.0.0");
    expect(readme).toContain("Node 22+");
    expect(readme).not.toContain("Node 18+");
  });
});
