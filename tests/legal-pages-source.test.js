// @vitest-environment node
import * as fileSystem from "node:fs/promises";
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  POLICY_FILES,
  generateLegalPages,
  renderLegalPage,
  validateLegalIdentity,
} from "../scripts/generate-legal-pages.mjs";
import {
  PUBLIC_BUSINESS_NAME,
  PUBLIC_SUPPORT_EMAIL,
  formatMailtoHref,
} from "../src/config/publicIdentity.js";

const temporaryDirectories = [];
const identity = {
  supportEmail: "help@example.com",
  businessName: "Example Travel LLC",
};

const titles = {
  "privacy.html": "Privacy Policy",
  "terms.html": "Terms of Service",
  "refunds.html": "Refund Policy",
  "acceptable-use.html": "Acceptable Use Policy",
};

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) =>
    rm(directory, { recursive: true, force: true })));
});

describe("legal identity validation", () => {
  it.each([
    [{ supportEmail: "", businessName: "Example LLC" }, "SUPPORT_EMAIL"],
    [{ supportEmail: "help@example.com", businessName: "" }, "LEGAL_BUSINESS_NAME"],
    [{ supportEmail: "not-an-email", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help@example.com\nBcc:bad@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: ".help@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help.@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "he..lp@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: `${"a".repeat(65)}@example.com`, businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: `help@${"a".repeat(64)}.com`, businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help@example..com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help@.example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help@example.com.", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help@-example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help?subject=bad@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "help#fragment@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: "hélp@example.com", businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
    [{ supportEmail: `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(62)}`, businessName: "Example LLC" }, "valid SUPPORT_EMAIL"],
  ])("rejects invalid operator identity %#", (candidate, message) => {
    expect(() => validateLegalIdentity(candidate)).toThrow(message);
  });

  it("trims valid operator identity", () => {
    expect(validateLegalIdentity({
      supportEmail: "  help@example.com  ",
      businessName: "  Example Travel LLC  ",
    })).toEqual(identity);
  });

  it("formats a standards-safe mailto URI for valid local-part punctuation", () => {
    expect(formatMailtoHref("hello+trips@example.com")).toBe("mailto:hello%2Btrips@example.com");
  });

  it("keeps the fixed policy manifest private and the public filename list immutable", async () => {
    const module = await import("../scripts/generate-legal-pages.mjs");
    expect(module.documents).toBeUndefined();
    expect(Object.isFrozen(POLICY_FILES)).toBe(true);
    expect(() => POLICY_FILES.push("injected.html")).toThrow();
  });
});

describe("legal page renderer", () => {
  it.each(Object.entries(titles))("renders the complete semantic %s document", (file, title) => {
    const html = renderLegalPage({ file, ...identity });

    expect(html).toContain("<!doctype html>");
    expect(html).toContain('<html lang="en">');
    expect(html).toContain("<header>");
    expect(html).toContain("<main");
    expect(html).toContain("<section>");
    expect(html).toContain("<footer>");
    expect(html).toContain(`<h1>${title}</h1>`);
    expect(html).toContain("Effective July 15, 2026");
    expect(html).toContain("Example Travel LLC");
    expect(html).toContain('href="mailto:help@example.com"');
    expect(html).toContain("These policies require qualified legal review before OffScript accepts live payments.");
  });

  it("links all policies in an accessible navigation landmark", () => {
    const html = renderLegalPage({
      file: "privacy.html",
      ...identity,
    });

    expect(html).toContain('<nav aria-label="Legal policies">');
    for (const [file, title] of Object.entries(titles)) {
      expect(html).toContain(`href="/${file}"`);
      expect(html).toContain(`>${title}</a>`);
    }
  });

  it("escapes injected business text in visible content", () => {
    const html = renderLegalPage({
      file: "privacy.html",
      supportEmail: "help@example.com",
      businessName: '<img src=x onerror="alert(1)"> & Friends',
    });

    expect(html).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; Friends");
    expect(html).not.toContain("<img src=x");
  });

  it.each(["../privacy.html", "/privacy.html", "C:\\temp\\privacy.html", "nested/privacy.html", "privacy.html/child"])(
    "refuses unsafe or non-canonical policy name %s",
    (file) => expect(() => renderLegalPage({ file, ...identity })).toThrow("approved legal document"),
  );

  it("ignores injected document content and renders only the fixed approved manifest", () => {
    const html = renderLegalPage({
      file: "privacy.html",
      document: { title: "Injected", sections: [["Injected", "Injected"]] },
      ...identity,
    });
    expect(html).toContain("<h1>Privacy Policy</h1>");
    expect(html).not.toContain("<h1>Injected</h1>");
  });

  it("escapes visible email text while using an encoded mailto local part", () => {
    const html = renderLegalPage({
      file: "privacy.html",
      supportEmail: "hello+trips@example.com",
      businessName: "Example Travel LLC",
    });
    expect(html).toContain('href="mailto:hello%2Btrips@example.com"');
    expect(html).toContain(">hello+trips@example.com</a>");
  });

  it("discloses the providers implemented in Release 1 without claiming planned providers are active", () => {
    const providerText = renderLegalPage({ file: "privacy.html", ...identity });

    expect(providerText).toContain("Anthropic");
    expect(providerText).toContain("Cloudflare");
    expect(providerText).toContain("Supabase");
    expect(providerText).toContain("Stripe");
    expect(providerText).not.toContain("Brave");
    expect(providerText).not.toContain("DeepSeek");
    expect(providerText).not.toContain("Google supplies place and weather facts");
  });
});

describe("legal page generator", () => {
  it("writes only the four approved policy paths to an injected output directory", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-"));
    temporaryDirectories.push(outputDir);

    const written = await generateLegalPages({ outputDir, ...identity });

    expect(written.map((path) => path.replaceAll("\\", "/").split("/").at(-1)).sort()).toEqual(
      [...POLICY_FILES].sort(),
    );
    for (const [file, title] of Object.entries(titles)) {
      expect(await readFile(join(outputDir, file), "utf8")).toContain(title);
    }
  });

  it("refuses an output path that is not an existing directory", async () => {
    await expect(generateLegalPages({
      outputDir: join(tmpdir(), "offscript-legal-does-not-exist"),
      ...identity,
    })).rejects.toThrow("output directory");
  });

  it("refuses a symlinked output directory", async () => {
    const root = await mkdtemp(join(tmpdir(), "offscript-legal-link-"));
    temporaryDirectories.push(root);
    const real = join(root, "real");
    const linked = join(root, "linked");
    await fileSystem.mkdir(real);
    try {
      await symlink(real, linked, process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) return;
      throw error;
    }
    await expect(generateLegalPages({ outputDir: linked, ...identity })).rejects.toThrow(/unsafe|symbolic/i);
  });

  it("refuses a symlinked policy destination without changing its target", async () => {
    const root = await mkdtemp(join(tmpdir(), "offscript-legal-destination-"));
    temporaryDirectories.push(root);
    const outputDir = join(root, "public");
    await fileSystem.mkdir(outputDir);
    const outside = join(root, "outside.html");
    await writeFile(outside, "DO NOT CHANGE");
    try {
      await symlink(outside, join(outputDir, "privacy.html"), "file");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) return;
      throw error;
    }
    await expect(generateLegalPages({ outputDir, ...identity })).rejects.toThrow(/unsafe|symbolic/i);
    expect(await readFile(outside, "utf8")).toBe("DO NOT CHANGE");
  });

  it.each(["stage", "backup"])("refuses a pre-existing symlinked %s transaction path", async (kind) => {
    const root = await mkdtemp(join(tmpdir(), "offscript-legal-transaction-link-"));
    temporaryDirectories.push(root);
    const outputDir = join(root, "public");
    await fileSystem.mkdir(outputDir);
    const outside = join(root, "outside.html");
    await writeFile(outside, "DO NOT CHANGE");
    const probe = join(outputDir, "symlink-probe");
    try {
      await symlink(outside, probe, "file");
      await rm(probe);
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) return;
      throw error;
    }
    const transactionRoot = join(outputDir, ".offscript-legal-fixed");
    const transactionPath = join(transactionRoot, `privacy.html.${kind}`);
    await expect(generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "fixed", beforeOperation: async ({ phase }) => {
        if (phase !== "acquire") return;
        await symlink(outside, transactionPath, "file");
      } },
    )).rejects.toThrow(/unsafe/i);
    expect(await readFile(outside, "utf8")).toBe("DO NOT CHANGE");
  });

  it.each(["file", "directory"])("does not touch a colliding transaction %s", async (collisionType) => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-collision-"));
    temporaryDirectories.push(outputDir);
    const transactionRoot = join(outputDir, ".offscript-legal-fixed");
    if (collisionType === "file") await writeFile(transactionRoot, "CONCURRENT OWNER");
    else {
      await fileSystem.mkdir(transactionRoot);
      await writeFile(join(transactionRoot, "sentinel"), "CONCURRENT OWNER");
    }

    await expect(generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "fixed" },
    )).rejects.toThrow(/transaction|exist|collision/i);

    if (collisionType === "file") expect(await readFile(transactionRoot, "utf8")).toBe("CONCURRENT OWNER");
    else expect(await readFile(join(transactionRoot, "sentinel"), "utf8")).toBe("CONCURRENT OWNER");
  });

  it("does not follow or remove a colliding transaction symlink", async () => {
    const root = await mkdtemp(join(tmpdir(), "offscript-legal-collision-link-"));
    temporaryDirectories.push(root);
    const outputDir = join(root, "public");
    const outside = join(root, "outside");
    const transactionRoot = join(outputDir, ".offscript-legal-fixed");
    await fileSystem.mkdir(outputDir);
    await fileSystem.mkdir(outside);
    await writeFile(join(outside, "sentinel"), "CONCURRENT OWNER");
    try {
      await symlink(outside, transactionRoot, process.platform === "win32" ? "junction" : "dir");
    } catch (error) {
      if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) return;
      throw error;
    }
    await expect(generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "fixed" },
    )).rejects.toThrow(/transaction|exist|collision/i);
    expect(await readFile(join(outside, "sentinel"), "utf8")).toBe("CONCURRENT OWNER");
  });

  it("lets only one concurrent run own a deterministic transaction id", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-concurrent-"));
    temporaryDirectories.push(outputDir);
    let releaseFirst;
    const holdFirst = new Promise((resolve) => { releaseFirst = resolve; });
    let acquired;
    const firstAcquired = new Promise((resolve) => { acquired = resolve; });
    const first = generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "fixed", beforeOperation: async ({ phase }) => {
        if (phase === "acquire") {
          acquired();
          await holdFirst;
        }
      } },
    );
    await firstAcquired;

    await expect(generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "fixed" },
    )).rejects.toThrow(/transaction|exist|collision/i);
    releaseFirst();
    await first;
    expect((await readdir(outputDir)).sort()).toEqual([...POLICY_FILES].sort());
  });

  it.each(["stage", "backup", "publish", "cleanup"])(
    "rolls back all files and cleans transaction artifacts when %s fails",
    async (failedPhase) => {
      const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-atomic-"));
      temporaryDirectories.push(outputDir);
      const originals = new Map(POLICY_FILES.map((file) => [file, Buffer.from(`ORIGINAL:${file}\r\n`)]));
      await Promise.all([...originals].map(([file, bytes]) => writeFile(join(outputDir, file), bytes)));
      let phaseCalls = 0;

      await expect(generateLegalPages(
        { outputDir, ...identity },
        { beforeOperation: ({ phase }) => {
          if (phase === failedPhase && ++phaseCalls === 2) throw new Error(`injected ${phase} failure`);
        } },
      )).rejects.toThrow(`injected ${failedPhase} failure`);

      for (const [file, bytes] of originals) {
        expect(await readFile(join(outputDir, file))).toEqual(bytes);
      }
      expect((await readdir(outputDir)).sort()).toEqual([...POLICY_FILES].sort());
    },
  );

  it("leaves no partial policies or artifacts after a first-generation publish failure", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-first-"));
    temporaryDirectories.push(outputDir);
    let publishes = 0;
    await expect(generateLegalPages(
      { outputDir, ...identity },
      { beforeOperation: ({ phase }) => {
        if (phase === "publish" && ++publishes === 2) throw new Error("injected first publish failure");
      } },
    )).rejects.toThrow("injected first publish failure");
    expect(await readdir(outputDir)).toEqual([]);
  });

  it("retains owned recovery artifacts when rollback itself fails", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-recovery-"));
    temporaryDirectories.push(outputDir);
    await Promise.all(POLICY_FILES.map((file) => writeFile(join(outputDir, file), `ORIGINAL:${file}`)));
    let publishes = 0;
    await expect(generateLegalPages(
      { outputDir, ...identity },
      { transactionId: () => "recovery", beforeOperation: ({ phase }) => {
        if (phase === "publish" && ++publishes === 2) throw new Error("publish failed");
        if (phase === "rollback") throw new Error("rollback failed");
      } },
    )).rejects.toThrow(/rollback/i);

    const transactionRoot = join(outputDir, ".offscript-legal-recovery");
    const recoveryFiles = await readdir(transactionRoot);
    expect(recoveryFiles.some((file) => file.endsWith(".backup"))).toBe(true);
  });

  it("retains the owned transaction directory when an original cannot be restored", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-restore-failure-"));
    temporaryDirectories.push(outputDir);
    await Promise.all(POLICY_FILES.map((file) => writeFile(join(outputDir, file), `ORIGINAL:${file}`)));
    const restoreFailure = { ...fileSystem };
    restoreFailure.rename = async (from, to) => {
      if (String(from).endsWith("terms.html.backup") && String(to).endsWith("terms.html")) {
        throw new Error("injected restore failure");
      }
      return fileSystem.rename(from, to);
    };
    let publishes = 0;

    await expect(generateLegalPages(
      { outputDir, ...identity },
      {
        fileSystem: restoreFailure,
        transactionId: () => "restore-failure",
        beforeOperation: ({ phase }) => {
          if (phase === "publish" && ++publishes === 2) throw new Error("injected publish failure");
        },
      },
    )).rejects.toThrow(/rollback was incomplete/i);

    const transactionRoot = join(outputDir, ".offscript-legal-restore-failure");
    expect(await readFile(join(transactionRoot, "terms.html.backup"), "utf8"))
      .toBe("ORIGINAL:terms.html");
  });

  it("fails identity validation before touching an existing policy set", async () => {
    const outputDir = await mkdtemp(join(tmpdir(), "offscript-legal-prerender-"));
    temporaryDirectories.push(outputDir);
    await writeFile(join(outputDir, "privacy.html"), "ORIGINAL");
    await expect(generateLegalPages({
      outputDir,
      supportEmail: "invalid",
      businessName: "Example Travel LLC",
    })).rejects.toThrow("valid SUPPORT_EMAIL");
    expect(await readFile(join(outputDir, "privacy.html"), "utf8")).toBe("ORIGINAL");
    expect(await readdir(outputDir)).toEqual(["privacy.html"]);
  });
});

describe("legal stylesheet and app navigation", () => {
  it("provides readable, responsive policy pages with visible focus", async () => {
    const css = await readFile("public/legal.css", "utf8");
    expect(css).toContain("#ff8a70");
    expect(css).toContain("#aa98ff");
    expect(css).toContain("68ch");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("outline:");
    expect(css).toContain("@media(max-width:520px)");
  });

  it("adds every policy to the app footer without behavioral advertising", async () => {
    const source = await readFile("src/App.jsx", "utf8");
    for (const file of POLICY_FILES) expect(source).toContain(`href=\"/${file}\"`);
    expect(source).not.toMatch(/google-analytics|googletagmanager|facebook\.net|doubleclick/i);
  });

  it("wires the operator-provided support address into the app", async () => {
    const source = await readFile("src/App.jsx", "utf8");
    expect(source).toContain("PUBLIC_SUPPORT_EMAIL");
    expect(source).toContain("formatMailtoHref(PUBLIC_SUPPORT_EMAIL)");
  });
});

describe("published legal pages", () => {
  it.each(Object.entries(titles))("publishes %s with the real operator identity", async (file, title) => {
    const html = await readFile(`public/${file}`);
    expect(html.toString("utf8")).toContain(`<h1>${title}</h1>`);
    expect(html.toString("utf8")).toContain(PUBLIC_BUSINESS_NAME);
    expect(html.toString("utf8")).toContain(`href="${formatMailtoHref(PUBLIC_SUPPORT_EMAIL)}"`);
    expect(html.toString("utf8")).not.toMatch(/example\.com|placeholder|support@example/i);
  });

  it.each(POLICY_FILES)("keeps committed %s byte-for-byte in sync with the canonical renderer", async (file) => {
    const committed = await readFile(resolve("public", file));
    const rendered = Buffer.from(renderLegalPage({
      file,
      supportEmail: PUBLIC_SUPPORT_EMAIL,
      businessName: PUBLIC_BUSINESS_NAME,
    }), "utf8");
    expect(committed).toEqual(rendered);
  });

  it("exposes the guarded package generator command", async () => {
    const packageJson = JSON.parse(await readFile("package.json", "utf8"));
    expect(packageJson.scripts.legal).toBe("node scripts/generate-legal-pages.mjs");
    expect(packageJson.scripts.check).toContain("npm test");
  });
});
