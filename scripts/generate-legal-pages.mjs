import * as defaultFileSystem from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatMailtoHref, normalizePublicEmail } from "../src/config/publicIdentity.js";

export const POLICY_FILES = Object.freeze([
  "privacy.html",
  "terms.html",
  "refunds.html",
  "acceptable-use.html",
]);

const policyDocuments = Object.freeze({
  "privacy.html": Object.freeze({ title: "Privacy Policy", sections: Object.freeze([
    Object.freeze(["Information we collect", "We collect your email address, trip preferences, saved itineraries, credit history, and the transaction references needed to operate OffScript. Stripe processes payment-card details; OffScript does not receive or store full card numbers."]),
    Object.freeze(["How we use information", "We use information to authenticate accounts, create and revise itineraries, maintain credits, prevent abuse, provide support, process refunds, and measure product reliability without recording itinerary content in analytics."]),
    Object.freeze(["Service providers", "Cloudflare hosts the application, provides bot protection, and stores shared-trip data; Supabase provides authentication and database services; Stripe processes payments; and Anthropic assembles itineraries and supplies hosted web-search results. Google serves interface fonts, and optional outbound Google Maps and Search links open only when you choose them. Limited trip facts may be processed internationally by these providers."]),
    Object.freeze(["Sensitive information", "Do not submit passport data, booking documents, medical records, exact home addresses, or identifying information about children. Accessibility and dietary needs should be described only as planning constraints."]),
    Object.freeze(["Retention and deletion", "Private trip, booking, and expense data is deleted within 30 days of an approved account-deletion request. Minimal financial records may be retained when required for tax, accounting, fraud, refund, or legal obligations. Operational logs are normally retained for 30 days."]),
    Object.freeze(["Your choices", "You may request account-data export or deletion by contacting the support address below. You may also stop using OffScript and sign out at any time."]),
  ]) }),
  "terms.html": Object.freeze({ title: "Terms of Service", sections: Object.freeze([
    Object.freeze(["The service", "OffScript provides AI-assisted travel planning. It does not sell travel, make reservations, provide emergency services, or guarantee that a venue, route, price, forecast, safety fact, or accessibility detail remains current."]),
    Object.freeze(["Accounts", "You are responsible for access to your email account and for activity performed through your magic-link session. You must provide accurate information and may not create accounts to evade credit, promotion, or safety limits."]),
    Object.freeze(["Credits and revisions", "Each verified new account receives one free trip. Paid credits do not expire. Each completed trip includes two successful AI revisions during the seven days after delivery. Promotional credits have no cash value and expire 90 days after redemption."]),
    Object.freeze(["Travel responsibility", "Verify reservations, opening hours, prices, weather, transportation, entry requirements, health guidance, emergency information, dietary suitability, and accessibility directly with authoritative sources before relying on them."]),
    Object.freeze(["Acceptable use", "You must follow the Acceptable Use Policy. We may suspend access required to protect users, providers, payment systems, or the service."]),
    Object.freeze(["Disclaimers", "OffScript is provided on an as-available basis to the maximum extent allowed by law. Nothing in an itinerary is professional medical, legal, safety, or financial advice."]),
  ]) }),
  "refunds.html": Object.freeze({ title: "Refund Policy", sections: Object.freeze([
    Object.freeze(["Unused paid credits", "You may request a refund of unused paid trip credits within 14 days of purchase by contacting support from the email address used for the account."]),
    Object.freeze(["Used credits", "A consumed credit is non-refundable unless OffScript failed to deliver a usable itinerary. A technical generation failure automatically returns the reserved credit."]),
    Object.freeze(["Promotions", "Free and promotional credits have no cash value and are non-refundable. Promotional credits expire 90 days after redemption; paid credits do not expire."]),
    Object.freeze(["Manual review", "If a refund request covers a purchase whose credits were already reserved or consumed, the request enters manual review. Approved refunds return to the original payment method through Stripe."]),
  ]) }),
  "acceptable-use.html": Object.freeze({ title: "Acceptable Use Policy", sections: Object.freeze([
    Object.freeze(["Permitted use", "Use OffScript for lawful personal or business travel planning while respecting venue rules, local laws, intellectual property, and the rights and safety of other people."]),
    Object.freeze(["Prohibited conduct", "Do not automate promotion redemption, evade account or rate limits, probe security controls, scrape private data, interfere with service operation, resell accounts or credits, submit unlawful content, or use itineraries to facilitate harm."]),
    Object.freeze(["Prohibited data", "Do not submit passwords, payment-card numbers, passports, government identifiers, medical records, booking documents, exact home addresses, or identifying information about children."]),
    Object.freeze(["Enforcement", "We may block a request, revoke promotional access, suspend an account, preserve evidence, or contact appropriate providers or authorities when reasonably necessary to protect the service or comply with law."]),
  ]) }),
});

export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[character]);

export function validateLegalIdentity({ supportEmail, businessName }) {
  const rawSupport = String(supportEmail || "");
  const support = normalizePublicEmail(rawSupport);
  const business = String(businessName || "").trim();
  if (!rawSupport.trim()) throw new Error("SUPPORT_EMAIL is required");
  if (!business) throw new Error("LEGAL_BUSINESS_NAME is required");
  if (!support) throw new Error("A valid SUPPORT_EMAIL is required");
  return { supportEmail: support, businessName: business };
}

function approvedDocument(file) {
  if (typeof file !== "string" || basename(file) !== file || !POLICY_FILES.includes(file)) {
    throw new Error("An approved legal document filename is required");
  }
  return policyDocuments[file];
}

const legalNavigation = () => POLICY_FILES
  .map((file) => `<a href="/${file}">${escapeHtml(policyDocuments[file].title)}</a>`)
  .join(" · ");

export function renderLegalPage({ file, supportEmail, businessName }) {
  const document = approvedDocument(file);
  const identity = validateLegalIdentity({ supportEmail, businessName });
  const sections = document.sections
    .map(([heading, body]) => `<section><h2>${escapeHtml(heading)}</h2><p>${escapeHtml(body)}</p></section>`)
    .join("\n");
  const mailto = escapeHtml(formatMailtoHref(identity.supportEmail));
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(document.title)} · OffScript</title><link rel="stylesheet" href="/legal.css"></head>
<body><a class="skip-link" href="#content">Skip to content</a><header><a href="/" aria-label="OffScript home">OFFSCRIPT</a></header><main id="content"><h1>${escapeHtml(document.title)}</h1><p>Effective July 15, 2026</p>${sections}<section><h2>Contact</h2><p>${escapeHtml(identity.businessName)} · <a href="${mailto}">${escapeHtml(identity.supportEmail)}</a></p><p><strong>These policies require qualified legal review before OffScript accepts live payments.</strong></p></section></main><footer><nav aria-label="Legal policies">${legalNavigation()}</nav></footer></body></html>`;
}

async function lstatIfPresent(fileSystem, path) {
  try {
    return await fileSystem.lstat(path);
  } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

function transactionCollision(path) {
  return new Error(`Legal transaction collision at: ${path}`);
}

function unsafePath(path) {
  return new Error(`Refusing unsafe legal output path: ${path}`);
}

async function assertOutputDirectory(fileSystem, target) {
  const stats = await lstatIfPresent(fileSystem, target);
  if (!stats) throw new Error("The legal output directory must already exist");
  if (stats.isSymbolicLink() || !stats.isDirectory()) throw unsafePath(target);
}

async function acquireTransactionRoot(fileSystem, target, id, beforeOperation) {
  const transactionRoot = containedPath(target, `.offscript-legal-${id}`);
  const existing = await lstatIfPresent(fileSystem, transactionRoot);
  if (existing) throw transactionCollision(transactionRoot);
  await fileSystem.mkdir(transactionRoot, { mode: 0o700 });
  await beforeOperation({ phase: "acquire", transactionRoot });
  return transactionRoot;
}

function containedPath(target, name) {
  if (basename(name) !== name) throw unsafePath(name);
  const path = resolve(target, name);
  if (dirname(path) !== target) throw unsafePath(path);
  return path;
}

async function assertRegularOrMissing(fileSystem, path) {
  const stats = await lstatIfPresent(fileSystem, path);
  if (stats && (stats.isSymbolicLink() || !stats.isFile())) throw unsafePath(path);
  return stats;
}

async function readVerifiedRegularFile(fileSystem, path, expectedStats) {
  const handle = await fileSystem.open(path, "r");
  try {
    const openedStats = await handle.stat();
    if (!openedStats.isFile() || openedStats.dev !== expectedStats.dev || openedStats.ino !== expectedStats.ino) {
      throw unsafePath(path);
    }
    const bytes = await handle.readFile();
    const finalStats = await assertRegularOrMissing(fileSystem, path);
    if (!finalStats || finalStats.dev !== openedStats.dev || finalStats.ino !== openedStats.ino) throw unsafePath(path);
    return bytes;
  } finally {
    await handle.close();
  }
}

async function restoreOriginal(fileSystem, target, entry) {
  const backupStats = await assertRegularOrMissing(fileSystem, entry.backup);
  if (!backupStats) {
    const handle = await fileSystem.open(entry.backup, "wx", 0o600);
    try {
      await handle.writeFile(entry.originalBytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
  }
  if (await lstatIfPresent(fileSystem, entry.destination)) throw unsafePath(entry.destination);
  await fileSystem.rename(entry.backup, entry.destination);
  entry.backedUp = false;
}

async function removeRegularIfPresent(fileSystem, target, path) {
  await assertOutputDirectory(fileSystem, target);
  const stats = await assertRegularOrMissing(fileSystem, path);
  if (stats) await fileSystem.rm(path, { force: true });
}

export async function generateLegalPages(
  { outputDir, supportEmail, businessName },
  { fileSystem = defaultFileSystem, beforeOperation = () => undefined, transactionId = randomUUID } = {},
) {
  const identity = validateLegalIdentity({ supportEmail, businessName });
  const rendered = POLICY_FILES.map((file) => ({
    file,
    bytes: Buffer.from(renderLegalPage({ file, ...identity }), "utf8"),
  }));
  const target = resolve(outputDir);
  await assertOutputDirectory(fileSystem, target);
  const id = String(transactionId());
  if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("Unable to create a safe legal generation transaction");
  const transactionRoot = await acquireTransactionRoot(fileSystem, target, id, beforeOperation);
  const entries = rendered.map(({ file, bytes }) => ({
    file,
    bytes,
    destination: containedPath(target, file),
    staging: resolve(transactionRoot, `${file}.stage`),
    backup: resolve(transactionRoot, `${file}.backup`),
    hadOriginal: false,
    originalBytes: null,
    staged: false,
    backedUp: false,
    published: false,
  }));

  const rollbackErrors = [];
  try {
    for (const entry of entries) {
      await assertOutputDirectory(fileSystem, target);
      const destinationStats = await assertRegularOrMissing(fileSystem, entry.destination);
      entry.hadOriginal = Boolean(destinationStats);
      if (destinationStats) entry.originalBytes = await readVerifiedRegularFile(fileSystem, entry.destination, destinationStats);
      if (await lstatIfPresent(fileSystem, entry.staging)) throw unsafePath(entry.staging);
      if (await lstatIfPresent(fileSystem, entry.backup)) throw unsafePath(entry.backup);
      await beforeOperation({ phase: "stage", file: entry.file, transactionRoot });
      const handle = await fileSystem.open(entry.staging, "wx", 0o600);
      try {
        await handle.writeFile(entry.bytes);
        await handle.sync();
      } finally {
        await handle.close();
      }
      entry.staged = true;
    }

    for (const entry of entries) {
      await beforeOperation({ phase: "backup", file: entry.file });
      await assertOutputDirectory(fileSystem, target);
      const destinationStats = await assertRegularOrMissing(fileSystem, entry.destination);
      if (Boolean(destinationStats) !== entry.hadOriginal) throw unsafePath(entry.destination);
      if (!entry.hadOriginal) continue;
      if (await lstatIfPresent(fileSystem, entry.backup)) throw unsafePath(entry.backup);
      await fileSystem.rename(entry.destination, entry.backup);
      entry.backedUp = true;
    }

    for (const entry of entries) {
      await beforeOperation({ phase: "publish", file: entry.file, transactionRoot });
      await assertOutputDirectory(fileSystem, target);
      const stagingStats = await assertRegularOrMissing(fileSystem, entry.staging);
      if (!stagingStats || await lstatIfPresent(fileSystem, entry.destination)) throw unsafePath(entry.destination);
      await fileSystem.rename(entry.staging, entry.destination);
      entry.staged = false;
      entry.published = true;
    }

    for (const entry of entries) {
      if (entry.backedUp) {
        await beforeOperation({ phase: "cleanup", file: entry.file, transactionRoot });
        await removeRegularIfPresent(fileSystem, target, entry.backup);
      }
    }
    await fileSystem.rm(transactionRoot, { recursive: true, force: true });
    return entries.map(({ destination }) => destination);
  } catch (error) {
    let rollbackHookError = null;
    try {
      await beforeOperation({ phase: "rollback", transactionRoot });
    } catch (rollbackError) {
      rollbackHookError = rollbackError;
    }

    if (rollbackHookError) {
      throw rollbackHookError;
    }

    for (const entry of [...entries].reverse()) {
      try {
        if (entry.published) await removeRegularIfPresent(fileSystem, target, entry.destination);
        if (entry.backedUp) {
          await assertOutputDirectory(fileSystem, target);
          await restoreOriginal(fileSystem, target, entry);
        }
        await removeRegularIfPresent(fileSystem, target, entry.staging);
        await removeRegularIfPresent(fileSystem, target, entry.backup);
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }

    // Never destroy the only recoverable copies after a rollback error. An
    // operator can inspect and restore the owned transaction directory.
    if (rollbackErrors.length === 0) {
      try {
        await fileSystem.rm(transactionRoot, { recursive: true, force: true });
      } catch (cleanupError) {
        rollbackErrors.push(cleanupError);
      }
    }

    if (rollbackErrors.length) throw new AggregateError([error, ...rollbackErrors], "Legal generation failed and rollback was incomplete");
    throw error;
  }
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : "";
if (invokedPath === fileURLToPath(import.meta.url)) {
  await generateLegalPages({
    outputDir: fileURLToPath(new URL("../public", import.meta.url)),
    supportEmail: process.env.SUPPORT_EMAIL,
    businessName: process.env.LEGAL_BUSINESS_NAME,
  });
}
