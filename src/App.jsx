import { useState, useEffect, useRef } from "react";
import { formatMailtoHref, PUBLIC_SUPPORT_EMAIL } from "./config/publicIdentity.js";
import { DevDiagnostics } from "./dev/DevDiagnostics.jsx";
import { TripAlertBanner } from "./features/alerts/TripAlertBanner.jsx";
import { ExpandableStopCard } from "./features/itinerary/ExpandableStopCard.jsx";
import {
  findAffectedStop,
  focusAndScrollStop,
  moveStopWithinDay,
  reconcileOpenStops,
  researchStatusLabel,
  stopDomId,
  stopIdentity,
  toggleOpenStop,
  venueCostLabel,
} from "./features/itinerary/stopExpansionState.js";
import {
  alertDismissalKey,
  loadTripAlert,
} from "./features/alerts/alertService.js";
import { canOpenTripCode } from "./features/trips/tripCode.js";
import { AccountMenu } from "./features/auth/AccountMenu.jsx";
import { useAuth } from "./features/auth/AuthProvider.jsx";
import {
  completePlanningJob,
  releasePlanningJob,
  startPlanningJob,
} from "./features/billing/planningJobs.js";
import {
  beginPlanningOperation,
  endPlanningOperation,
  matchingRevisionMetadata,
  planningMutationIsLocked,
  planningSessionIdentity,
  planningSessionIsCurrent,
  revisionIsEligible,
} from "./features/billing/planningLifecycle.js";
import { PricingPanel } from "./features/billing/PricingPanel.jsx";
import { PromoRedeemer } from "./features/promotions/PromoRedeemer.jsx";
import { AdminPromoPanel } from "./features/promotions/AdminPromoPanel.jsx";
import {
  clearCheckoutAttempt,
  loadCheckoutAttempt,
  reconcileCheckoutAttempt,
  saveCheckoutAttempt,
} from "./features/billing/checkoutReconciliation.js";
import { TurnstileWidget } from "./features/security/TurnstileWidget.jsx";
import { authenticatedFetch } from "./lib/authenticatedFetch.js";
import { getPublicConfig } from "./lib/publicConfig.js";
import { isTrustedStripeCheckoutUrl } from "../shared/checkout.js";

// ---------- design tokens ----------
const T = {
  night: "#120E1E",
  panel: "#1C1630",
  panelSoft: "#241C3D",
  line: "#38305A",
  ink: "#F2EDFF",
  inkDim: "#A79DC9",
  coral: "#FF6B4A",
  violet: "#8B6CFF",
  amber: "#FFC24B",
};

const MUSIC = ["House / EDM", "Hip-Hop / R&B", "Latin / Reggaeton", "Afrobeats", "Techno", "Live Bands / Indie", "Country", "Jazz / Soul", "Top 40 / Anything"];
const VIBES = [
  "Sightseeing & Landmarks", "Self-guided Walking Tour", "Family Friendly Events", "Hidden local gems", "Museums & Art Galleries",
  "Historical & Cultural Tours", "Adventure & Outdoors", "Parks & Nature Walks", "Wellness, Spa & Relaxation",
  "Shopping & Boutiques", "Theme Parks & Attractions", "Live Sports & Events", "Theater & Performing Arts",
  "Pool & Beach Clubs", "Fine Dining Experiences", "Street Food & Markets", "Food crawl", "Brunch spots",
  "Cafes & Coffee Shops", "Live music & Concerts", "Nightclubs", "Bar hopping", "Rooftops", "Cocktail bars",
  "Speakeasies", "Other",
];
const BAR_STYLES = ["Dive bars", "High-end", "Trendy / scene", "Mix it up"];
const DIETARY = ["No restrictions", "Vegan", "Vegetarian", "Halal", "Kosher", "Gluten-free", "Pescatarian", "Nut allergy"];
const CLUB_TRIGGERS = ["Nightclubs", "Live music & Concerts"];
const BAR_TRIGGERS = ["Bar hopping"];
const FOOD_TRIGGERS = ["Fine Dining Experiences", "Street Food & Markets", "Food crawl", "Brunch spots", "Cafes & Coffee Shops"];
const BUDGETS = ["$", "$$", "$$$"];
const GETAROUND = ["Walk + transit", "Rideshare", "Mix of both"];
const TYPE_ICON = { food: "🍽️", drinks: "🍸", club: "🎧", activity: "🎯", coffee: "☕", walk: "🚶" };

let TASTE_HINT = "";
async function recordTaste(avoidName, likedName) {
  try {
    if (!window.storage) return;
    let t = { avoid: [], liked: [] };
    try { t = JSON.parse((await window.storage.get("taste:v1")).value) || t; } catch {}
    const push = (arr, v) => { const a = (arr || []).filter((x) => x !== v); a.push(v); return a.slice(-15); };
    t.avoid = push(t.avoid, avoidName); t.liked = push(t.liked, likedName);
    await window.storage.set("taste:v1", JSON.stringify(t));
  } catch (e) { console.error("taste save failed:", e); }
}
const venueKey = (name = "") => "v:" + String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const walkUrl = (route, city) => {
  const pts = route.map((r) => encodeURIComponent(`${r} ${city}`));
  return `https://www.google.com/maps/dir/?api=1&origin=${pts[0]}&destination=${pts[pts.length - 1]}${pts.length > 2 ? `&waypoints=${pts.slice(1, -1).join("%7C")}` : ""}&travelmode=walking`;
};

function modeIcon(m = "") {
  const s = m.toLowerCase();
  if (/(walk|foot)/.test(s)) return "🚶";
  if (/(uber|lyft|ride|taxi|cab|car)/.test(s)) return "🚕";
  if (/(subway|metro|train|rail)/.test(s)) return "🚇";
  if (/(tram|streetcar)/.test(s)) return "🚋";
  if (/(bus|ttc|transit)/.test(s)) return "🚌";
  if (/(ferry|boat)/.test(s)) return "⛴️";
  if (/(bike|scooter)/.test(s)) return "🚲";
  return "📍";
}
const mapsUrl = (stop, city) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${stop.name} ${stop.area || ""} ${city}`.trim())}`;
const routeUrl = (stops, city, origin) => `https://www.google.com/maps/dir/${[...(origin && origin.trim() ? [encodeURIComponent(`${origin.trim()} ${city}`)] : []), ...stops.map((s) => encodeURIComponent(`${s.name} ${city}`))].join("/")}`;
function curSym(stops) {
  for (const s of stops || []) {
    const m = /^\s*([^\d\s.,-]{1,3})\s?[\d.]/.exec(s.go?.c || "");
    if (m) return m[1];
  }
  return "$";
}
function sumTransit(stops) {
  let total = 0, found = false;
  stops.forEach((s) => {
    const m = /([\d.]+)/.exec(s.go?.c || "");
    if (m) { total += parseFloat(m[1]); found = true; }
  });
  return found ? Math.round(total * 100) / 100 : null;
}

// booking deep links — built from city + dates, no AI needed
const bookingLinks = (city, start, end) => ({
  flights: [
    { label: "Google Flights", url: `https://www.google.com/travel/flights?q=${encodeURIComponent(`flights to ${city} on ${start} through ${end}`)}` },
    { label: "Skyscanner", url: `https://www.skyscanner.com/transport/flights-to/${city.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}/` },
    { label: "Slickdeals Travel", url: "https://slickdeals.net/deals/travel/" },
  ],
  hotels: [
    { label: "Google Hotels", url: `https://www.google.com/travel/hotels?q=${encodeURIComponent(`hotels in ${city}`)}&checkin=${start}&checkout=${end}` },
    { label: "Booking.com", url: `https://www.booking.com/searchresults.html?ss=${encodeURIComponent(city)}&checkin=${start}&checkout=${end}` },
  ],
  cars: [
    { label: "Kayak Cars", url: `https://www.kayak.com/cars/${encodeURIComponent(city)}/${start}/${end}` },
    { label: "Google", url: `https://www.google.com/search?q=${encodeURIComponent(`car rental ${city} ${start}`)}` },
  ],
});
const LOADING_LINES = [
  "Scanning X for what's buzzing…",
  "Reading local Reddit threads…",
  "Checking new openings this month…",
  "Cross-checking city guides & blogs…",
  "Finding events on your exact dates…",
  "Asking the locals (digitally)…",
];

// ---------- calendar export (.ics) ----------
function parseTime12(t = "") {
  const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(t.trim());
  if (!m) return { h: 12, min: 0 };
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  const ap = (m[3] || "").toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  return { h, min };
}
function stopMinutes(t) {
  if (!t) return null;
  const m = /(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(String(t).trim());
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const mn = m[2] ? parseInt(m[2], 10) : 0;
  const ap = (m[3] || "").toUpperCase();
  if (ap === "PM" && h < 12) h += 12;
  if (ap === "AM" && h === 12) h = 0;
  let mins = h * 60 + mn;
  if (h < 5) mins += 1440; // small hours belong to the night before
  return mins;
}
const icsEsc = (s = "") => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const pad2 = (n) => String(n).padStart(2, "0");
function rezLeadDays(rez = "") {
  const r = rez.toLowerCase();
  const n = parseFloat((/([\d.]+)\s*(?:-\s*([\d.]+))?/.exec(r) || [])[2] || (/([\d.]+)/.exec(r) || [])[1] || 0);
  if (/month/.test(r)) return Math.round((n || 1) * 30);
  if (/(wk|week)/.test(r)) return Math.round((n || 1) * 7);
  if (/day/.test(r)) return Math.max(1, Math.round(n || 3));
  if (/(today|now|asap|guestlist)/.test(r)) return 2;
  return 7;
}
function icsForTrip(form, days) {
  const base = new Date(form.startDate + "T12:00:00");
  const ev = [];
  days.forEach((day, i) => {
    const d = new Date(base); d.setDate(d.getDate() + i);
    (day.stops || []).forEach((s, j) => {
      const { h, min } = parseTime12(s.time);
      const dur = s.type === "walk" ? 120 : 90;
      const st = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min);
      const en = new Date(st.getTime() + dur * 60000);
      const fmt = (x) => `${x.getFullYear()}${pad2(x.getMonth() + 1)}${pad2(x.getDate())}T${pad2(x.getHours())}${pad2(x.getMinutes())}00`;
      const desc = [s.why, s.tip && `Tip: ${s.tip}`, s.top && `Order: ${s.top}`, mapsUrl(s, form.city)].filter(Boolean).join("\\n");
      const vlines = [
        "BEGIN:VEVENT",
        `UID:offscript-${i}-${j}-${st.getTime()}@offscript`,
        `DTSTART:${fmt(st)}`,
        `DTEND:${fmt(en)}`,
        `SUMMARY:${icsEsc(`${TYPE_ICON[s.type] || "📍"} ${s.name}`)}`,
        `LOCATION:${icsEsc(`${s.area || ""}${s.area ? ", " : ""}${form.city}`)}`,
        `DESCRIPTION:${icsEsc(desc)}`,
      ];
      if (s.rez) vlines.push(
        "BEGIN:VALARM", "ACTION:DISPLAY",
        `TRIGGER:-P${rezLeadDays(s.rez)}D`,
        `DESCRIPTION:${icsEsc(`Book now: ${s.name} — ${s.rez}`)}`,
        "END:VALARM"
      );
      vlines.push("END:VEVENT");
      ev.push(vlines.join("\r\n"));
    });
  });
  return `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//OffScript//Itinerary//EN\r\nCALSCALE:GREGORIAN\r\n${ev.join("\r\n")}\r\nEND:VCALENDAR`;
}
function downloadICS(form, days) {
  const blob = new Blob([icsForTrip(form, days)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `offscript-${form.city.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- 🖼️ day card -> PNG (pure canvas, no libraries) ----------
function wrapText(ctx, text, maxW) {
  const words = String(text || "").split(" ");
  const out = []; let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; }
    else line = t;
  }
  if (line) out.push(line);
  return out.slice(0, 2);
}
function dayToPNG(form, day, i) {
  const W = 1080, headH = 220, stopH = 150, footH = 90;
  const stops = day.stops || [];
  const H = headH + stops.length * stopH + footH;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  x.fillStyle = T.night; x.fillRect(0, 0, W, H);
  const grad = x.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, T.coral); grad.addColorStop(1, T.violet);
  x.fillStyle = grad; x.fillRect(0, 0, W, 10);
  x.fillStyle = T.coral; x.font = "700 26px sans-serif";
  x.fillText(`DAY ${i + 1} · ${day.date}${day.wx ? `  ·  ${day.wx.s} ${day.wx.t}` : ""}`.toUpperCase(), 48, 74);
  x.fillStyle = T.ink; x.font = "800 52px sans-serif";
  x.fillText(day.theme || "Your day", 48, 138);
  x.fillStyle = T.inkDim; x.font = "400 26px sans-serif";
  x.fillText(`${form.city} · ${form.budget}`, 48, 180);
  stops.forEach((s, j) => {
    const y = headH + j * stopH;
    x.fillStyle = T.panel; x.beginPath();
    x.roundRect(40, y, W - 80, stopH - 18, 18); x.fill();
    x.strokeStyle = T.line; x.stroke();
    x.fillStyle = T.amber; x.font = "700 26px sans-serif"; x.fillText(s.time || "", 64, y + 42);
    x.fillStyle = T.ink; x.font = "700 32px sans-serif";
    x.fillText(`${TYPE_ICON[s.type] || "📍"} ${s.name}`.slice(0, 44), 200, y + 44);
    x.fillStyle = T.inkDim; x.font = "400 24px sans-serif";
    x.fillText([s.area, s.go && `${s.go.m} ${s.go.t || ""}`].filter(Boolean).join("  ·  ").slice(0, 70), 200, y + 78);
    if (s.rez) { x.fillStyle = T.amber; x.font = "700 22px sans-serif"; x.fillText(`📅 ${s.rez}`, 200, y + 110); }
    else if (s.why) {
      x.fillStyle = T.ink; x.globalAlpha = 0.85; x.font = "400 22px sans-serif";
      wrapText(x, s.why, W - 300).forEach((ln, k) => x.fillText(ln, 200, y + 108 + k * 26));
      x.globalAlpha = 1;
    }
  });
  x.fillStyle = grad; x.font = "800 30px sans-serif"; x.fillText("OFFSCRIPT", 48, H - 36);
  x.fillStyle = T.inkDim; x.font = "400 22px sans-serif"; x.fillText("planned live from the web", 250, H - 36);
  cv.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `offscript-day${i + 1}.png`;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }, "image/png");
}

// ---------- rough spend heuristic ($/person, beyond transit) ----------
const SPEND = {
  food: { "$": 18, "$$": 45, "$$$": 95 },
  drinks: { "$": 15, "$$": 30, "$$$": 60 },
  club: { "$": 20, "$$": 40, "$$$": 80 },
  coffee: { "$": 6, "$$": 9, "$$$": 14 },
  activity: { "$": 12, "$$": 28, "$$$": 60 },
  walk: { "$": 0, "$$": 0, "$$$": 0 },
};
function estDaySpend(stops, budget) {
  let sum = 0;
  (stops || []).forEach((s) => { sum += (SPEND[s.type] || SPEND.activity)[budget] ?? 0; });
  const transit = sumTransit(stops) || 0;
  return Math.round(sum + transit);
}

// ---------- packing hints from weather + vibes ----------
function packingHints(days, vibes = []) {
  const temps = [];
  let rain = false;
  (days || []).forEach((d) => {
    const t = d.wx?.t || "";
    (t.match(/-?\d+/g) || []).forEach((n) => temps.push(parseInt(n, 10)));
    if (/(rain|storm|shower|drizzle|🌧|⛈|🌦)/i.test(d.wx?.s || "")) rain = true;
  });
  const hi = temps.length ? Math.max(...temps) : null;
  const lo = temps.length ? Math.min(...temps) : null;
  const out = [];
  if (hi !== null && hi >= 27) out.push("sunscreen & light layers");
  if (lo !== null && lo <= 8) out.push("a warm jacket");
  else if (lo !== null && lo <= 16) out.push("a light jacket for evenings");
  if (rain) out.push("a compact umbrella");
  if (vibes.some((v) => CLUB_TRIGGERS.includes(v) || v === "Bar hopping" || v === "Rooftops")) out.push("a dress-code-friendly night outfit");
  if (vibes.some((v) => /walking|sightseeing|parks|adventure|street food/i.test(v))) out.push("comfortable walking shoes");
  if (vibes.some((v) => /pool|beach/i.test(v))) out.push("swimwear");
  return out;
}

const BUZZ_COLOR = { new: T.coral, viral: T.violet, local: T.amber };

function buzzTone(buzz = "") {
  const b = buzz.toLowerCase();
  if (b.includes("new") || b.includes("open")) return "new";
  if (b.includes("trend") || b.includes("buzz") || b.includes("viral") || b.includes(" x") || b.includes("reddit") || b.includes("twitter")) return "viral";
  return "local";
}

// ---------- shared research context ----------
function buildContext(form, dateText) {
  const group = `${form.males} guys, ${form.females} girls${form.kids > 0 ? `, and ${form.kids} kid${form.kids > 1 ? "s" : ""} (under 18)` : ""}, adult ages ${form.ageRanges.length ? form.ageRanges.join(" & ") : "mixed"}`;
  const wantsClubs = form.vibes.some((v) => CLUB_TRIGGERS.includes(v));
  const wantsBars = form.vibes.some((v) => BAR_TRIGGERS.includes(v));
  const dietary = (form.dietary || []).filter((d) => d !== "No restrictions");

  // event-listing sites to check, based on what they picked
  const eventSrc = new Set();
  if (wantsClubs) ["ra.co (Resident Advisor)", "edmtrain.com", "dice.fm"].forEach((s) => eventSrc.add(s));
  if (form.vibes.includes("Live music & Concerts")) ["bandsintown.com", "songkick.com", "axs.com", "ticketmaster.com"].forEach((s) => eventSrc.add(s));
  if (form.vibes.includes("Theater & Performing Arts")) ["todaytix.com", "playbill.com"].forEach((s) => eventSrc.add(s));
  if (form.vibes.includes("Live Sports & Events")) ["axs.com", "seatgeek.com", "ticketmaster.com"].forEach((s) => eventSrc.add(s));
  if (eventSrc.size || form.vibes.includes("Family Friendly Events")) ["eventbrite.com", `Time Out ${form.city} / local event calendars`].forEach((s) => eventSrc.add(s));

  const wants = [...form.vibes.filter((v) => v !== "Other"), form.otherVibe.trim()].filter(Boolean).join(", ") || "a great time";

  return [
    `- Group: ${group}`,
    `- What they want: ${wants}`,
    `- Budget: ${form.budget}`,
    `- Getting around: ${form.getAround} — realistic modes between stops, real local cost per person`,
    form.hotel && form.hotel.trim() ? `- Base: staying at/near ${form.hotel.trim()} — start each day from here, cluster stops so the way home is easy` : "",
    `- Food & drink sources: ${form.city} subreddit food threads, eater.com ${form.city}, Michelin Guide (incl. Bib Gourmand), theinfatuation.com, respected local critics/blogs. Hunt hidden gems + new trendy openings locals rave about — never tourist traps`,
    eventSrc.size ? `- Club nights/concerts/shows/events: check ${[...eventSrc].join(", ")} + ${form.city}-specific listings — recommend the ACTUAL event/lineup on ${dateText}, with venue name` : "",
    form.kids > 0 ? `- Kids in group (HARD: daytime + dinner stops family-appropriate; requested nightlife scheduled late + noted adults-only)` : "",
    wantsClubs && form.music.length ? `- Music they love (match club nights/live acts/DJ lineups): ${form.music.join(", ")}` : "",
    wantsBars && form.barStyles.length ? `- Bar hopping style: ${form.barStyles.join(", ")} — every bar pick must match` : "",
    dietary.length ? `- Dietary (HARD: every food stop genuinely works for ${dietary.join(", ")} — verify menus via search, don't guess)` : "",
    form.notes ? `- Extra notes: ${form.notes}` : "",
    TASTE_HINT ? `- This group's past behavior (soft signal, don't over-index): ${TASTE_HINT}` : "",
  ].filter(Boolean).join("\n");
}

const FIXER_INTRO = (city) => `Plugged-in local fixer in ${city} — you know new spots before the guides do.`;
const SEARCH_INTRO = (city, dateText) => `
Search web NOW: what's hot in ${city} — new openings, X (Twitter) + Reddit buzz, local guides/blogs, real events/club nights/pop-ups on ${dateText}. Today's real date: ${new Date().toDateString()}. Only open, current places.
`;
const STOP_SCHEMA = `{"time":"7:30 PM","name":"Place","type":"food|drinks|club|activity|coffee|walk","area":"neighborhood","why":"max 12 words — why it fits THIS group","tip":"max 10 words insider tip","buzz":"2-4 word tag e.g. New in 2026 | Buzzing on Reddit | Local favorite","rez":"ONLY if booking truly needed (fine dining, hot brunch, club tables): max 6 words when to book e.g. Book 2-3 wks ahead — omit otherwise","w":"official website domain ONLY if verified via search e.g. barraval.com — omit if unsure, never guess","ig":"Instagram handle e.g. @barraval — omit if unsure","top":"FOOD stops only: 3-5 most-ordered dishes, comma-separated","go":{"m":"mode e.g. TTC streetcar / Walk / Uber","c":"est cost per person in LOCAL currency with symbol e.g. $3.35 / €4 / ¥210 (0 if walking)","t":"est time e.g. 12 min"},"alt":[{"n":"Alternative place","a":"area","b":"max 5 words why"}]}`;
const OUTPUT_RULES = (useSearch, origin = "downtown") => `Every stop: "alt" = EXACTLY 3 alternatives (same category, nearby, researched — no filler). "walk" stops: 2 alts + "route":[4-6 real waypoints in walking order]. "go" = from previous stop (first stop: from ${origin}). ${useSearch ? "Max 3 quick searches, then output JSON immediately." : "Output JSON immediately."} ONLY the JSON — no commentary, no summary. Every string very short.`;

// ---------- generic research call: retries with search ×2, then knowledge-only; handles pause_turn; salvages truncation ----------
async function researchJSON(buildPrompt, validate, requestContext) {
  async function callOnce(useSearch) {
    let messages = [{ role: "user", content: buildPrompt(useSearch) }];
    let data = null;
    const model = ACTIVE_MODEL || "claude-sonnet-4-6";

    // web search can pause mid-turn; keep continuing until we get a final answer
    for (let round = 0; round < 4; round++) {
      const body = { model, max_tokens: 1000, messages };
      if (useSearch) body.tools = [{ type: "web_search_20250305", name: "web_search" }];

      const res = await fetch("/api/anthropic", {
        method: "POST",
        headers: apiHeaders(requestContext),
        body: JSON.stringify(body),
      });

      let raw = await res.text();
      try {
        data = JSON.parse(raw);
      } catch {
        throw new Error(`Non-JSON response (status ${res.status})`);
      }
      if (data.error) throw new Error(data.error.message || "API returned an error");
      if (!res.ok) throw new Error(`Request failed (${res.status})`);

      if (data.stop_reason === "pause_turn" && Array.isArray(data.content)) {
        messages = [...messages, { role: "assistant", content: data.content }];
        continue;
      }
      break;
    }

    const text = (data.content || [])
      .map((b) => (b.type === "text" ? b.text : ""))
      .filter(Boolean)
      .join("\n")
      .replace(/```json|```/g, "");
    const start = text.indexOf("{");
    if (start === -1) throw new Error("No plan in response");
    let parsed;
    try {
      parsed = JSON.parse(text.slice(start, text.lastIndexOf("}") + 1));
    } catch {
      // response was likely cut off — salvage the complete items we did get
      const lastComplete = text.lastIndexOf("}]}");
      if (lastComplete > start) parsed = JSON.parse(text.slice(start, lastComplete + 3) + "]}");
      else throw new Error("Plan JSON was malformed");
    }
    validate(parsed); // throws if the shape is wrong for this generator
    if (!ACTIVE_MODEL) ACTIVE_MODEL = model; // this config works — lock it in
    return { parsed, live: useSearch };
  }

  // try live research twice, then fall back to knowledge-only so the trip still gets planned
  const plans = [true, true, false];
  let lastErr;
  for (let i = 0; i < plans.length; i++) {
    try {
      return await callOnce(plans[i]);
    } catch (e) {
      console.error(`Research attempt ${i + 1} (search=${plans[i]}) failed:`, e);
      lastErr = e;
      if (i < plans.length - 1) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastErr;
}

// ---------- city matchmaker: picks a destination when the user is just exploring ----------
async function pickCityCall(form, requestContext) {
  const group = `${form.males} guys, ${form.females} girls${form.kids > 0 ? `, ${form.kids} kids` : ""}, ages ${form.ageRanges.join(" & ") || "mixed"}`;
  const wants = [...form.vibes.filter((v) => v !== "Other"), form.otherVibe.trim()].filter(Boolean).join(", ") || "a great time";
  const buildPrompt = (useSearch) => `You are a travel matchmaker with impeccable taste.
${useSearch ? `Use web search to check seasonality, weather, and notable events for these dates before deciding.
` : ""}Pick the single BEST destination city for this trip (${form.startDate} → ${form.endDate}):
- Group: ${group}
- Into: ${wants}
- Budget: ${form.budget} · Getting around: ${form.getAround}
${form.notes ? `- Notes: ${form.notes}` : ""}
Consider the season and weather on those exact dates, events happening then, and fit for this group. Favor a surprise-worthy pick over the obvious one.
Respond with ONLY JSON: {"city":"City, Country or State","why":"max 15 words — why this city, these dates, this group"}`;
  const { parsed } = await researchJSON(buildPrompt, (p) => {
    if (!p.city || typeof p.city !== "string") throw new Error("No city picked");
  }, requestContext);
  return { city: parsed.city, why: parsed.why || "" };
}

// ---------- PHASE 1: trip architect — one call plans the whole trip skeleton ----------
async function architectTrip({ form, dateList, avoidNames = [] }, requestContext) {
  const allDates = dateList.join("; ");
  const ctx = buildContext(form, allDates);
  const buildPrompt = (useSearch) => `Elite trip architect for ${form.city} — you design trips locals envy.
${useSearch ? SEARCH_INTRO(form.city, allDates) : ""}
Design skeleton of a ${dateList.length}-day trip (${dateList[0]} → ${dateList[dateList.length - 1]}):
${ctx}
${form.vibes.includes("Self-guided Walking Tour") ? `- Exactly one day includes a type "walk" stop (self-guided walking tour)` : ""}
${form.startTime ? `- Day 1: arrival ~${form.startTime} — nothing before that` : ""}
${form.endTime ? `- Final day: departure ~${form.endTime} — everything wraps comfortably before it` : ""}
Rules: exactly 4 stops/day. ZERO venue repeats across trip.${avoidNames.length ? ` NEVER use these already-planned venues: ${avoidNames.join(", ")}.` : ""} Cluster each day by neighborhood. Realistic pacing (late brunch → afternoon → dinner → night). Slot real events/club nights on exact dates when they fit. Rooftop/viewpoint/beach stops at golden hour for that date's sunset. Mix brand-new/trendy spots with true local favorites tourists miss.

ONLY a JSON object, no markdown, no preamble:
{"carRental":{"rec":"Yes|No|Optional","why":"max 12 words — worth renting a car for this exact trip?"},"stayArea":"best neighborhood to stay, max 8 words","days":[{"theme":"3-5 word day title","wx":{"t":"31°/22°C","s":"max 3 words + emoji"},"stops":[{"t":"7:30 PM","n":"Venue name","k":"food|drinks|club|activity|coffee|walk","a":"neighborhood"}]}]}
"days" in this exact date order: ${allDates} — exactly ${dateList.length} days. "wx"/day: real forecast if ≤~10 days out, else seasonal normal. ${useSearch ? "Max 3 quick searches, then output JSON immediately." : "Output JSON immediately."} ONLY the JSON. Every string very short.`;

  const { parsed, live } = await researchJSON(buildPrompt, (p) => {
    if (!Array.isArray(p.days) || p.days.length !== dateList.length) throw new Error("Skeleton came back incomplete");
    if (p.days.some((d) => !Array.isArray(d.stops) || !d.stops.length)) throw new Error("Skeleton has empty days");
  }, requestContext);

  return {
    carRental: parsed.carRental || null,
    stayArea: parsed.stayArea || null,
    days: parsed.days.map((d, i) => ({
      date: dateList[i],
      theme: d.theme || "Your day",
      wx: d.wx || null,
      stops: (d.stops || []).map((s) => ({ time: s.t, name: s.n, type: s.k, area: s.a })),
      live,
      enriched: false,
    })),
  };
}

// ---------- PHASE 2: parallel day enrichment — details, alternatives, transit for a fixed skeleton ----------
async function enrichDay({ form, day, dayNum, totalDays }, requestContext) {
  const ctx = buildContext(form, day.date);
  const skeleton = day.stops.map((s) => `${s.time} — ${s.name} (${s.type}, ${s.area})`).join("\n");
  const buildPrompt = (useSearch) => `${FIXER_INTRO(form.city)}
${useSearch ? SEARCH_INTRO(form.city, day.date) : ""}
DAY ${dayNum}/${totalDays} (${day.date}) — FIXED skeleton, pre-planned to avoid repeats across the trip:
${skeleton}

Context:
${ctx}

Enrich EVERY stop with researched detail. Keep names, times, order, types EXACTLY as given — substitute ONLY if a venue is permanently closed (pick similar, same neighborhood + type).

ONLY a JSON object, no markdown, no preamble:
{"stops":[${STOP_SCHEMA}],"phr":[{"p":"short local phrase","m":"meaning"}]}
Same ${day.stops.length} stops, same order. "phr": ONLY if the local language isn't English — exactly 3 phrases a visitor needs for THIS day's stops (ordering, reserving, thanking); omit entirely for English-speaking cities. ${OUTPUT_RULES(useSearch, form.hotel && form.hotel.trim() ? form.hotel.trim() : "downtown")}`;

  const { parsed, live } = await researchJSON(buildPrompt, (p) => {
    if (!Array.isArray(p.stops) || !p.stops.length) throw new Error("Enrichment came back empty");
  }, requestContext);
  return { stops: parsed.stops, phr: Array.isArray(parsed.phr) ? parsed.phr.slice(0, 4) : null, live };
}

// ---------- single-day generator: powers day refresh + the fallback path if the architect fails ----------
async function generateSingleDay({ form, date, dayNum, totalDays, avoid = [] }, requestContext) {
  const ctx = buildContext(form, date);
  const buildPrompt = (useSearch) => `${FIXER_INTRO(form.city)}
${useSearch ? SEARCH_INTRO(form.city, date) : ""}
Plan DAY ${dayNum}/${totalDays} for this group:
${ctx}
${form.vibes.includes("Self-guided Walking Tour") ? `- Include ONE self-guided walking tour stop (type "walk")` : ""}
${dayNum === 1 && form.startTime ? `- Arrival ~${form.startTime} — nothing before that` : ""}
${dayNum === totalDays && form.endTime ? `- Departure ~${form.endTime} — everything wraps comfortably before it` : ""}
${avoid.length ? `- Do NOT repeat: ${avoid.join(", ")}` : ""}
Mix: ≥1 very new/trendy spot, ≥1 true local favorite tourists miss. Realistic pacing (late brunch → afternoon → dinner → night).

ONLY a JSON object, no markdown, no preamble:
{"theme":"3-5 word day title","wx":{"t":"31°/22°C","s":"max 3 words + emoji"},"stops":[${STOP_SCHEMA}]}
"wx" = weather for ${date}: real forecast if ≤~10 days out, else seasonal normal. Exactly 4 stops.
${OUTPUT_RULES(useSearch, form.hotel && form.hotel.trim() ? form.hotel.trim() : "downtown")}`;

  const { parsed, live } = await researchJSON(buildPrompt, (p) => {
    if (!Array.isArray(p.stops) || !p.stops.length) throw new Error("Plan came back empty");
  }, requestContext);
  return { date, theme: parsed.theme || "Your day", wx: parsed.wx || null, stops: parsed.stops, live, enriched: true };
}

// ---------- single-stop research: fills in real details after a swap (one cheap call) ----------
async function enrichStop({ form, day, stop, dayNum }, requestContext) {
  const ctx = buildContext(form, day.date);
  const buildPrompt = (useSearch) => `${FIXER_INTRO(form.city)}
${useSearch ? SEARCH_INTRO(form.city, day.date) : ""}
Research ONE stop on ${day.date}: ${stop.name} (${stop.type}, ${stop.area}) at ${stop.time}.
Context:
${ctx}
If permanently closed: substitute similar venue, same neighborhood + type.
ONLY a JSON object, no markdown, no preamble:
${STOP_SCHEMA}
"alt" = EXACTLY 3 alternatives (same category, nearby, researched). Omit "go". ${useSearch ? "Max 2 quick searches, then output JSON immediately." : "Output JSON immediately."} ONLY the JSON. Every string very short.`;
  const { parsed, live } = await researchJSON(buildPrompt, (p) => {
    if (!p.name || typeof p.name !== "string") throw new Error("Stop research came back empty");
  }, requestContext);
  return { stop: parsed, live };
}

// ---------- day fixer: re-times a manually edited day + rebuilds transit (one cheap call) ----------
async function fixDayCall({ form, day }, requestContext) {
  const list = day.stops.map((s, i) => `${i + 1}. ${s.name} (${s.type}, ${s.area})`).join("\n");
  const buildPrompt = () => `${FIXER_INTRO(form.city)}
Day in ${form.city} on ${day.date} was manually reordered. Stops in FINAL order:
${list}
- Getting around: ${form.getAround}
Re-time realistically (venue types + typical hours: brunch late morning, clubs late night) and rebuild transit between consecutive stops with real local costs.
ONLY a JSON object, no markdown, no preamble:
{"stops":[{"time":"7:30 PM","go":{"m":"mode e.g. Walk / Uber / metro","c":"est cost per person, local currency + symbol","t":"est time"}}]}
Exactly ${day.stops.length} entries, same order. First stop's "go" = from ${form.hotel && form.hotel.trim() ? form.hotel.trim() : "downtown"}. No searches needed — output JSON immediately. ONLY the JSON.`;
  const { parsed } = await researchJSON(buildPrompt, (p) => {
    if (!Array.isArray(p.stops) || p.stops.length !== day.stops.length) throw new Error("Fix came back incomplete");
  }, requestContext);
  return parsed.stops;
}

// ---------- trip tweaker: redesigns ONLY the days a request touches ----------
async function tweakCall({ form, days, note }, requestContext) {
  const cur = days.map((d, i) => `Day ${i + 1} (${d.date}) — ${d.theme}${d.wx?.s ? ` · wx: ${d.wx.s}` : ""}:
${d.stops.map((st) => `  ${st.time} ${st.name} (${st.type}, ${st.area})`).join("\n")}`).join("\n");
  const ctx = buildContext(form, `${form.startDate} → ${form.endDate}`);
  const buildPrompt = (useSearch) => `Elite trip architect for ${form.city}.
${useSearch ? SEARCH_INTRO(form.city, `${form.startDate} → ${form.endDate}`) : ""}
Current trip:
${cur}

Context:
${ctx}

User request: "${note}"
Redesign ONLY the day(s) needed to satisfy it. Zero venue repeats across the whole trip. Exactly 4 stops/day, realistic pacing, neighborhood clustering, respect each day's weather.
ONLY a JSON object, no markdown, no preamble:
{"days":[{"i":1,"theme":"3-5 word day title","stops":[{"t":"7:30 PM","n":"Venue","k":"food|drinks|club|activity|coffee|walk","a":"neighborhood"}]}]}
"i" = the day's original number. Include ONLY changed days (max 3). ${useSearch ? "Max 2 quick searches, then output JSON immediately." : "Output JSON immediately."} ONLY the JSON. Every string very short.`;
  const { parsed } = await researchJSON(buildPrompt, (p) => {
    if (!Array.isArray(p.days) || !p.days.length) throw new Error("Tweak came back empty");
    if (p.days.some((d) => !d.i || d.i < 1 || d.i > days.length || !Array.isArray(d.stops) || d.stops.length < 3)) throw new Error("Tweak has bad days");
  }, requestContext);
  return parsed.days;
}

// ---------- connection doctor ----------
// tests model names + header combos until one works, then locks it in for all calls
const MODEL_CANDIDATES = ["claude-sonnet-4-6", "claude-sonnet-4-5", "claude-3-7-sonnet-20250219", "claude-3-5-haiku-20241022"];
let ACTIVE_MODEL = null;
let USE_VERSION_HEADER = false;

function apiHeaders(requestContext) {
  const h = { "Content-Type": "application/json" };
  h.authorization = `Bearer ${requestContext.accessToken}`;
  h["x-planning-job"] = requestContext.jobId;
  if (USE_VERSION_HEADER) h["anthropic-version"] = "2023-06-01";
  return h;
}

async function tinyCall(model, withVersionHeader, requestContext) {
  const headers = {
    "Content-Type": "application/json",
    authorization: `Bearer ${requestContext.accessToken}`,
    "x-planning-job": requestContext.jobId,
  };
  if (withVersionHeader) headers["anthropic-version"] = "2023-06-01";
  const res = await fetch("/api/anthropic", {
    method: "POST",
    headers,
    body: JSON.stringify({ model, max_tokens: 1000, messages: [{ role: "user", content: "Reply with the single word: OK" }] }),
  });
  const raw = await res.text();
  let data;
  try { data = JSON.parse(raw); } catch { throw new Error(`non-JSON (status ${res.status})`); }
  if (data.error) throw new Error(data.error.message || "error");
  if (!res.ok) throw new Error(`status ${res.status}`);
}

async function findWorkingConfig(onProgress, requestContext) {
  if (ACTIVE_MODEL) return;
  const report = [];
  for (const m of MODEL_CANDIDATES) {
    for (const withHeader of [false, true]) {
      try {
        onProgress?.(`Testing connection: ${m}${withHeader ? " + version header" : ""}…`);
        await tinyCall(m, withHeader, requestContext);
        ACTIVE_MODEL = m;
        USE_VERSION_HEADER = withHeader;
        console.log(`Connection OK with ${m}, versionHeader=${withHeader}`);
        return;
      } catch (e) {
        report.push(`${m}${withHeader ? "+hdr" : ""}: ${e.message}`);
      }
    }
  }
  throw new Error(`The AI connection isn't available in this environment. If you're in the Claude mobile app, open this page at claude.ai in a browser (Safari/Chrome work) — the mobile app can't run AI-powered apps yet. Technical detail: ${report[0] || "all configurations rejected"}`);
}

function datesBetween(start, end, cap = 10) {
  const out = [];
  const d = new Date(start + "T12:00:00");
  const e = new Date(end + "T12:00:00");
  while (d <= e && out.length < cap) {
    out.push(d.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" }));
    d.setDate(d.getDate() + 1);
  }
  return out;
}

// persistence hygiene: comparison state (prev/fromRefresh) is session-local — never save or share it
const cleanDays = (arr = []) => arr.map(({ prev, fromRefresh, ...d }) => ({ ...d, stops: (d.stops || []).map(({ prevSelf, ...s }) => s) }));

// 🧪 dev harness data — load with trip code DEV; exercises rez, compare bar, undo, walk routes, non-USD costs
function devMockTrip(now = Date.now()) {
  const start = new Date(now);
  start.setUTCHours(12, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() + 1);
  const end = new Date(start.getTime() + 86400000);
  const dateLabel = (value) => value.toLocaleDateString("en-US", {
    timeZone: "UTC", weekday: "long", month: "short", day: "numeric",
  });
  const isoDate = (value) => value.toISOString().slice(0, 10);
  const mk = (time, name, type, area, extra = {}) => ({
    time, name, type, area, why: "Mock stop for layout testing only", tip: "Not a real tip",
    buzz: "Dev mock", alt: [{ n: "Alt One", a: area, b: "mock" }, { n: "Alt Two", a: area, b: "mock" }, { n: "Alt Three", a: area, b: "mock" }],
    go: { m: "Metro", c: "€2.10", t: "9 min" }, ...extra,
  });
  const d1 = {
    date: dateLabel(start), theme: "Dev Day One", wx: { t: "21°/14°C", s: "sunny ☀️" }, live: true, enriched: true,
    stops: [
      mk("11:00 AM", "Brunch Mock", "food", "Testville", { rez: "Book 2-3 wks ahead", top: "Eggs, Toast, Coffee" }),
      mk("2:00 PM", "Undoable Stop", "activity", "Testville", { prevSelf: mk("2:00 PM", "Original Pick", "activity", "Testville") }),
      mk("7:30 PM", "Dinner Mock", "food", "Old Town", { rez: "Reserve this week" }),
      mk("11:00 PM", "Club Mock", "club", "Old Town", { rez: "Get on guestlist" }),
    ],
  };
  d1.phr = [{ p: "L'addition, s'il vous plaît", m: "the check, please" }, { p: "Une table pour quatre", m: "table for four" }, { p: "Merci beaucoup", m: "thanks a lot" }];
  const oldD2 = {
    date: dateLabel(end), theme: "Old Version", wx: { t: "19°/12°C", s: "cloudy ☁️" }, live: true, enriched: true,
    stops: [mk("10:00 AM", "Old Cafe", "coffee", "Riverside"), mk("1:00 PM", "Old Walk", "walk", "Riverside", { route: ["Point A", "Point B", "Point C", "Point D"] }), mk("6:00 PM", "Old Dinner", "food", "Riverside"), mk("10:00 PM", "Old Bar", "drinks", "Riverside")],
  };
  const d2 = {
    date: dateLabel(end), theme: "New Version (compare me)", wx: { t: "19°/12°C", s: "cloudy ☁️" }, live: true, enriched: true, fromRefresh: true, prev: oldD2,
    stops: [mk("10:30 AM", "New Cafe", "coffee", "Harbor"), mk("1:30 PM", "New Museum", "activity", "Harbor"), mk("6:30 PM", "New Dinner", "food", "Harbor", { rez: "Book today" }), mk("10:30 PM", "New Bar", "drinks", "Harbor")],
  };
  return {
    form: { city: "Devtown", startDate: isoDate(start), endDate: isoDate(end), males: 2, females: 2, kids: 0, budget: "$$", hotel: "Hotel Mock" },
    tripMeta: { stayArea: "Testville (mock)", carRental: { rec: "No", why: "mock data" } },
    days: [d1, d2],
  };
}

// ---------- small pieces ----------
function Chip({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="px-3 py-1.5 rounded-full text-sm transition-all duration-150"
      style={{
        background: active ? "linear-gradient(120deg,#FF6B4A,#8B6CFF)" : T.panelSoft,
        color: active ? "#fff" : T.inkDim,
        border: `1px solid ${active ? "transparent" : T.line}`,
        fontFamily: "'Space Grotesk',sans-serif",
        fontWeight: active ? 700 : 400,
      }}
    >
      {label}
    </button>
  );
}

function Stepper({ label, value, onChange }) {
  const btn = {
    background: T.panelSoft, border: `1px solid ${T.line}`, color: T.ink,
    fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700,
  };
  return (
    <div className="flex items-center justify-between rounded-lg px-3 py-2" style={{ background: T.panelSoft, border: `1px solid ${T.line}` }}>
      <span className="text-sm" style={{ color: T.ink, fontFamily: "'Space Grotesk',sans-serif" }}>{label}</span>
      <div className="flex items-center gap-3">
        <button aria-label={`Fewer ${label}`} onClick={() => onChange(Math.max(0, Number(value) - 1))} className="w-9 h-9 rounded-lg text-lg active:scale-90 transition-transform" style={btn}>−</button>
        <span className="text-lg font-bold w-6 text-center" style={{ color: T.amber, fontFamily: "'Space Grotesk',sans-serif" }}>{value}</span>
        <button aria-label={`More ${label}`} onClick={() => onChange(Math.min(30, Number(value) + 1))} className="w-9 h-9 rounded-lg text-lg active:scale-90 transition-transform" style={{ ...btn, background: "linear-gradient(120deg,#FF6B4A33,#8B6CFF33)" }}>+</button>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <div className="text-xs uppercase mb-2" style={{ color: T.inkDim, letterSpacing: "0.15em", fontFamily: "'Space Grotesk',sans-serif" }}>
        {label}
      </div>
      {children}
    </div>
  );
}

const inputStyle = {
  background: T.panelSoft,
  border: `1px solid ${T.line}`,
  color: T.ink,
  fontFamily: "'Space Grotesk',sans-serif",
  colorScheme: "dark",
};

function StopLink({ label, url }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-xs font-bold px-2.5 py-1 rounded-lg"
      style={{ color: T.violet, background: T.panelSoft, border: `1px solid ${T.line}`, textDecoration: "none", fontFamily: "'Space Grotesk',sans-serif", whiteSpace: "nowrap" }}>
      {label} ↗
    </a>
  );
}

function Stop({ stop, dayIndex, stopIndex, expanded, onToggle, summaryRef, last, city, date, covers = 0, isoDate = "", onUndo = null, claim = "", onClaim = null, spent = null, onLog = null, voteCount = 0, voted = false, onVote = null, onSwap = null, onMoveUp = null, onMoveDown = null, onResearch = null, researching = false, manualMutationLocked = false, isNow = false, anchorId = undefined, devAlertTarget = false }) {
  const tone = BUZZ_COLOR[buzzTone(stop.buzz)];
  const railBtn = { background: T.panelSoft, border: `1px solid ${T.line}`, color: T.inkDim, borderRadius: 8, minWidth: 44, minHeight: 44, fontSize: 12, lineHeight: 1, cursor: "pointer" };
  const costLabel = venueCostLabel(stop);
  const researchLabel = researchStatusLabel(stop);
  const badgeStyle = { border: `1px solid ${T.line}`, background: T.panelSoft };
  return (
    <div className="flex gap-4" id={anchorId}>
      {/* time rail */}
      <div className="flex flex-col items-center" style={{ minWidth: "72px" }}>
        <div
          className="text-xs font-bold px-2 py-1 rounded"
          style={{ background: T.panelSoft, color: T.amber, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", whiteSpace: "nowrap" }}
        >
          {stop.time}
        </div>
        {!last && <div className="flex-1 w-px my-1 rail-line" style={{ background: `linear-gradient(${T.line}, transparent)` }} />}
      </div>
      {/* card column */}
      <div data-testid="expandable-stop" className="flex-1 mb-4" style={{ minWidth: 0 }}>
        <ExpandableStopCard
          id={anchorId}
          stopName={stop.name}
          expanded={expanded}
          onToggle={onToggle}
          summaryRef={summaryRef}
          devAlertTarget={devAlertTarget}
          accent={isNow ? "live" : voteCount >= 2 ? "favorite" : "default"}
          summary={(
            <>
              <span className="stop-card-summary__eyebrow">Day {dayIndex + 1} · Stop {stopIndex + 1} · {stop.time}</span>
              <span className="stop-card-summary__title">{TYPE_ICON[stop.type] || "📍"} {stop.name}</span>
              <span className="stop-card-summary__meta">{stop.area || "Area to confirm"} · {stop.type || "stop"}</span>
            </>
          )}
          badges={(
            <>
              <span className="stop-card-badge" style={badgeStyle}>{costLabel}</span>
              <span className="stop-card-badge" style={{ ...badgeStyle, color: stop.rez ? T.amber : T.inkDim }}>{stop.rez ? "Booking needed" : "Walk-in likely"}</span>
              <span className="stop-card-badge stop-card-badge--reserved" data-status-slot="allergy" aria-hidden="true" />
              <span className="stop-card-badge stop-card-badge--reserved" data-status-slot="access" aria-hidden="true" />
              {(voted || voteCount > 0) && <span className="stop-card-badge" style={{ ...badgeStyle, color: T.violet }}>👍 {voteCount || 1}{voted ? " · yours" : ""}</span>}
              <span className="stop-card-badge" style={{ ...badgeStyle, color: researchLabel === "Verified" ? tone : T.inkDim }}>{researchLabel}</span>
            </>
          )}
        >
          {stop.go && (
            <div className="inline-flex items-center gap-1.5 text-xs mb-3 px-2.5 py-1 rounded-full"
              style={{ background: T.panelSoft, border: `1px dashed ${T.line}`, color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
              <span>{modeIcon(stop.go.m)}</span>
              <span style={{ color: T.ink }}>{stop.go.m}</span>
              {stop.go.t && <span>· {stop.go.t}</span>}
              {stop.go.c && <span style={{ color: T.amber }}>· {stop.go.c}</span>}
              {/(uber|lyft|ride|taxi|cab)/i.test(stop.go.m || "") && (
                <a href={`https://m.uber.com/ul/?action=setPickup&pickup=my_location&dropoff%5Bformatted_address%5D=${encodeURIComponent(`${stop.name} ${city}`)}`}
                  target="_blank" rel="noreferrer" className="no-print" style={{ color: T.violet, fontWeight: 700, textDecoration: "none" }}>
                  · Book ↗
                </a>
              )}
            </div>
          )}
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-lg font-bold" style={{ color: T.ink, fontFamily: "'Space Grotesk',sans-serif" }}>
                {TYPE_ICON[stop.type] || "📍"} {stop.name}
              </span>
              <span className="text-xs" style={{ color: T.inkDim }}>{stop.area}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 no-print">
              {(onMoveUp || onMoveDown) && (
                <>
                  <button onClick={onMoveUp || undefined} disabled={manualMutationLocked || !onMoveUp} aria-disabled={manualMutationLocked || !onMoveUp} aria-label="Move venue to earlier slot"
                    style={{ ...railBtn, opacity: onMoveUp && !manualMutationLocked ? 1 : 0.25, cursor: onMoveUp && !manualMutationLocked ? "pointer" : "default" }}>▲</button>
                  <button onClick={onMoveDown || undefined} disabled={manualMutationLocked || !onMoveDown} aria-disabled={manualMutationLocked || !onMoveDown} aria-label="Move venue to later slot"
                    style={{ ...railBtn, opacity: onMoveDown && !manualMutationLocked ? 1 : 0.25, cursor: onMoveDown && !manualMutationLocked ? "pointer" : "default" }}>▼</button>
                </>
              )}
              {onUndo && (
                <button onClick={onUndo} disabled={manualMutationLocked} aria-disabled={manualMutationLocked} aria-label="Undo stop research" title="Back to the previous pick"
                  className="text-xs font-bold px-2 py-1 rounded-lg no-print"
                  style={{ color: T.amber, background: T.panelSoft, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", cursor: "pointer" }}>
                  ↩
                </button>
              )}
              {onClaim && (
                <button onClick={onClaim} aria-label={`Claim ${stop.name}`} title="Put your name on organizing this stop"
                  className="text-xs font-bold px-2 py-1 rounded-lg"
                  style={{ color: claim ? "#fff" : T.amber, background: claim ? "linear-gradient(120deg,#FFC24B,#FF6B4A)" : T.panelSoft, border: `1px solid ${claim ? "transparent" : T.line}`, fontFamily: "'Space Grotesk',sans-serif", cursor: "pointer", whiteSpace: "nowrap" }}>
                  🙋{claim ? ` ${claim}` : ""}
                </button>
              )}
              {onLog && (
                <button onClick={onLog} aria-label={`Log spend at ${stop.name}`} title="Log what you actually spent"
                  className="text-xs font-bold px-2 py-1 rounded-lg"
                  style={{ color: spent != null ? "#fff" : T.coral, background: spent != null ? "linear-gradient(120deg,#FF6B4A,#8B6CFF)" : T.panelSoft, border: `1px solid ${spent != null ? "transparent" : T.line}`, fontFamily: "'Space Grotesk',sans-serif", cursor: "pointer", whiteSpace: "nowrap" }}>
                  💸{spent != null ? ` ${spent}` : ""}
                </button>
              )}
              {onVote && (
                <button data-testid="vote-control" onClick={onVote} aria-pressed={voted} aria-label={`Vote for ${stop.name}`}
                  className="text-xs font-bold px-2 py-1 rounded-lg"
                  style={{
                    color: voted ? "#fff" : T.violet,
                    background: voted ? "linear-gradient(120deg,#FF6B4A,#8B6CFF)" : T.panelSoft,
                    border: `1px solid ${voted ? "transparent" : T.line}`,
                    fontFamily: "'Space Grotesk',sans-serif", cursor: "pointer",
                  }}>
                  👍{voteCount > 0 ? ` ${voteCount}` : ""}
                </button>
              )}
              <a href={mapsUrl(stop, city)} target="_blank" rel="noreferrer"
                className="text-xs font-bold px-2 py-1 rounded-lg"
                style={{ color: T.violet, border: `1px solid ${T.line}`, background: T.panelSoft, textDecoration: "none", fontFamily: "'Space Grotesk',sans-serif", whiteSpace: "nowrap" }}>
                Map ↗
              </a>
            </div>
          </div>
          {isNow && (
            <div className="text-xs font-bold mt-1 mr-1.5 inline-block px-2 py-0.5 rounded-full" style={{ color: T.coral, border: `1px solid ${T.coral}66`, background: `${T.coral}14` }}>
              <span style={{ animation: "pulseDot 1.6s infinite" }}>⦿</span> HAPPENING NOW
            </div>
          )}
          {voteCount >= 2 && (
            <div className="text-xs font-bold mt-1 mr-1.5 inline-block px-2 py-0.5 rounded-full" style={{ color: T.amber, border: `1px solid ${T.amber}55`, background: `${T.amber}14` }}>
              🔥 Group favorite · {voteCount} 👍
            </div>
          )}
          {stop.buzz && (
            <div className="text-xs font-bold mt-1 inline-block px-2 py-0.5 rounded-full" style={{ color: tone, border: `1px solid ${tone}55`, background: `${tone}14` }}>
              {stop.buzz}
            </div>
          )}
          {stop.rez && (
            <div className="text-xs font-bold mt-1 ml-1 inline-block px-2 py-0.5 rounded-full" style={{ color: T.amber, border: `1px solid ${T.amber}55`, background: `${T.amber}14` }}>
              📅 {stop.rez}
            </div>
          )}
          {!stop.why && (
            <p className="text-xs mt-2" style={{ color: T.inkDim, animation: "pulseDot 1.6s infinite" }}>Researching the details…</p>
          )}
          {stop.why && <p className="text-sm mt-2" style={{ color: T.ink, opacity: 0.9, lineHeight: 1.5 }}>{stop.why}</p>}
          {stop.top && (
            <p className="text-xs mt-2" style={{ color: T.coral }}>
              🔥 Most ordered: {stop.top}
            </p>
          )}
          {stop.tip && (
            <p className="text-xs mt-2" style={{ color: T.amber }}>
              ✦ {stop.tip}
            </p>
          )}
          {stop.why && (
            <div className="no-print flex flex-wrap gap-2 mt-3">
              {onResearch && (
                <button onClick={onResearch} disabled={researching || manualMutationLocked} aria-disabled={researching || manualMutationLocked}
                  className="text-xs font-bold px-2.5 py-1 rounded-lg"
                  style={{ color: "#fff", background: researching ? T.panelSoft : "linear-gradient(120deg,#FF6B4A,#8B6CFF)", border: "none", fontFamily: "'Space Grotesk',sans-serif", cursor: researching ? "wait" : "pointer" }}>
                  {researching ? "Researching…" : "🔎 Research this pick"}
                </button>
              )}
              {stop.w && <StopLink label="🌐 Website" url={`https://${String(stop.w).replace(/^https?:\/\//, "")}`} />}
              {stop.ig && <StopLink label="📸 Instagram" url={`https://www.instagram.com/${String(stop.ig).replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "")}`} />}
              {stop.rez ? (
                <a href={`https://www.google.com/search?q=${encodeURIComponent(`${stop.name} ${city} reservation book table`)}`} target="_blank" rel="noreferrer"
                  className="text-xs font-bold px-2.5 py-1 rounded-lg"
                  style={{ color: "#fff", background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", textDecoration: "none", fontFamily: "'Space Grotesk',sans-serif", whiteSpace: "nowrap" }}>
                  📅 Reserve now ↗
                </a>
              ) : (stop.type === "food" || stop.type === "drinks") && (
                <StopLink label="📅 Reserve" url={`https://www.google.com/search?q=${encodeURIComponent(`${stop.name} ${city} reservation book table`)}`} />
              )}
              {stop.type === "food" && (
                <StopLink label="🍴 OpenTable" url={`https://www.opentable.com/s?term=${encodeURIComponent(`${stop.name} ${city}`)}${covers ? `&covers=${covers}` : ""}${isoDate ? `&dateTime=${isoDate}T19%3A00` : ""}`} />
              )}
              {(stop.type === "club" || stop.type === "activity") && (
                <StopLink label="🎟️ Tickets" url={`https://www.google.com/search?q=${encodeURIComponent(`${stop.name} ${city} tickets${date ? " " + date : ""}`)}`} />
              )}
            </div>
          )}
          {Array.isArray(stop.route) && stop.route.length > 1 && (
            <div className="mt-3 rounded-lg p-3" style={{ background: T.panelSoft, border: `1px solid ${T.line}` }}>
              <div className="text-xs font-bold mb-1" style={{ color: T.ink }}>🚶 The route</div>
              <ol className="text-xs space-y-1" style={{ color: T.inkDim, paddingLeft: "1.1rem", listStyleType: "decimal" }}>
                {stop.route.map((w, k) => <li key={k}>{w}</li>)}
              </ol>
              <a href={walkUrl(stop.route, city)} target="_blank" rel="noreferrer"
                className="text-xs font-bold inline-block mt-2" style={{ color: T.violet, textDecoration: "none" }}>
                Walk this route in Google Maps ↗
              </a>
            </div>
          )}
          {Array.isArray(stop.alt) && stop.alt.length > 0 && (
            <details className="mt-3">
              <summary className="text-xs font-bold cursor-pointer select-none" style={{ color: T.violet }}>
                ⇄ {stop.alt.length} alternatives
              </summary>
              <div className="mt-2 space-y-2">
                {stop.alt.map((al, k) => (
                  <div key={k} className="flex items-start justify-between gap-2 text-xs rounded-lg px-3 py-2"
                    style={{ background: T.panelSoft, border: `1px solid ${T.line}` }}>
                    <span style={{ lineHeight: 1.5 }}>
                      <span style={{ color: T.ink, fontWeight: 700 }}>{al.n}</span>
                      {al.a && <span style={{ color: T.inkDim }}> · {al.a}</span>}
                      {al.b && <span style={{ color: T.inkDim }}> — {al.b}</span>}
                    </span>
                    <span className="flex items-center gap-2 shrink-0">
                      {onSwap && (
                        <button onClick={() => onSwap(k)} disabled={manualMutationLocked} aria-disabled={manualMutationLocked} aria-label={`Swap in ${al.n}`}
                          className="font-bold px-2 py-0.5 rounded"
                          style={{ color: "#fff", background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", border: "none", cursor: "pointer" }}>
                          ⇄ Use this
                        </button>
                      )}
                      <a href={mapsUrl({ name: al.n, area: al.a }, city)} target="_blank" rel="noreferrer"
                        style={{ color: T.violet, textDecoration: "none", whiteSpace: "nowrap" }}>
                        Map ↗
                      </a>
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}
        </ExpandableStopCard>
      </div>
    </div>
  );
}

function DayFooter({ stops, city, budget, origin, actuals = {} }) {
  const spentSum = (stops || []).reduce((a, s) => a + (actuals[venueKey(s.name)] || 0), 0);
  const total = sumTransit(stops);
  const spend = estDaySpend(stops, budget);
  return (
    <div className="flex items-center justify-between flex-wrap gap-2 rounded-xl px-4 py-3 mb-2"
      style={{ background: T.panelSoft, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
      <a href={routeUrl(stops, city, origin)} target="_blank" rel="noreferrer"
        className="text-sm font-bold" style={{ color: T.violet, textDecoration: "none" }}>
        🗺️ Open full day route in Google Maps ↗
      </a>
      <span className="text-xs" style={{ color: T.inkDim }}>
        {total !== null && <>Transit <span style={{ color: T.amber, fontWeight: 700 }}>~{curSym(stops)}{total}</span> · </>}
        Day ≈ <span style={{ color: T.amber, fontWeight: 700 }}>${spend}/person</span> (rough){spentSum > 0 && <> · Spent <span style={{ color: T.coral, fontWeight: 700 }}>{curSym(stops)}{Math.round(spentSum)}</span></>}
      </span>
    </div>
  );
}

function DayBalance({ stops }) {
  const parts = [
    { icon: "🌅", label: "morning", a: 5 * 60, b: 12 * 60 },
    { icon: "☀️", label: "afternoon", a: 12 * 60, b: 17 * 60 },
    { icon: "🌇", label: "evening", a: 17 * 60, b: 21 * 60 },
    { icon: "🌙", label: "night", a: 21 * 60, b: 29 * 60 },
  ];
  const mins = (stops || []).map((x) => stopMinutes(x.time)).filter((m) => m !== null);
  if (!mins.length) return null;
  const on = parts.map((p) => mins.some((m) => m >= p.a && m < p.b));
  const gaps = parts.filter((_, i) => !on[i]).map((p) => p.label);
  return (
    <div className="flex items-center gap-1.5 mt-2 no-print"
      title={gaps.length ? `Free time: ${gaps.join(", ")}` : "Every part of the day covered"}
      aria-label={gaps.length ? `Free day-parts: ${gaps.join(", ")}` : "Full day covered"}>
      {parts.map((p, i) => (
        <div key={p.label} className="flex-1 flex flex-col items-center" style={{ gap: 2 }}>
          <div style={{ width: "100%", height: 5, borderRadius: 3, background: on[i] ? "linear-gradient(90deg,#FF6B4A,#8B6CFF)" : T.panelSoft, border: on[i] ? "none" : `1px solid ${T.line}` }} />
          <span style={{ fontSize: 9, opacity: on[i] ? 0.9 : 0.35 }}>{p.icon}</span>
        </div>
      ))}
    </div>
  );
}

function LinkPill({ label, url }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="text-xs font-bold px-3 py-1.5 rounded-full"
      style={{ color: T.violet, background: T.panelSoft, border: `1px solid ${T.line}`, textDecoration: "none", fontFamily: "'Space Grotesk',sans-serif", whiteSpace: "nowrap" }}>
      {label} ↗
    </a>
  );
}

function TravelEssentials({ form, meta, days = [] }) {
  const links = bookingLinks(form.city, form.startDate, form.endDate);
  const rec = meta?.carRental?.rec || "";
  const recColor = /yes/i.test(rec) ? T.coral : /no/i.test(rec) ? T.inkDim : T.amber;
  const row = { fontFamily: "'Space Grotesk',sans-serif" };
  const pack = packingHints(days, form.vibes);
  const enrichedDays = days.filter((d) => d.enriched === true);
  const tripTotal = enrichedDays.length ? enrichedDays.reduce((a, d) => a + estDaySpend(d.stops, form.budget), 0) : null;
  return (
    <div className="rounded-xl p-4 mb-8 space-y-3" style={{ background: T.panel, border: `1px solid ${T.line}` }}>
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="text-xs uppercase" style={{ ...row, color: T.coral, letterSpacing: "0.2em", fontWeight: 700 }}>Travel essentials</div>
        {days.length > 0 && days.every((d) => d.enriched !== false) && (
          <button onClick={() => downloadICS(form, days)}
            className="no-print text-xs font-bold px-3 py-1.5 rounded-full"
            style={{ ...row, color: "#fff", background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", border: "none", cursor: "pointer" }}>
            📅 Add to Calendar (.ics)
          </button>
        )}
      </div>
      <div className="no-print flex items-center gap-2 flex-wrap" style={row}>
        <span className="text-sm w-16" style={{ color: T.ink }}>✈️ Fly</span>
        {links.flights.map((l) => <LinkPill key={l.label} {...l} />)}
      </div>
      <div className="no-print flex items-center gap-2 flex-wrap" style={row}>
        <span className="text-sm w-16" style={{ color: T.ink }}>🏨 Stay</span>
        {links.hotels.map((l) => <LinkPill key={l.label} {...l} />)}
      </div>
      {meta?.stayArea && (
        <div className="text-xs pl-1" style={{ ...row, color: T.amber }}>✦ Locals say stay in: {meta.stayArea}</div>
      )}
      <div className="no-print flex items-center gap-2 flex-wrap" style={row}>
        <span className="text-sm w-16" style={{ color: T.ink }}>🚗 Car</span>
        {links.cars.map((l) => <LinkPill key={l.label} {...l} />)}
      </div>
      {meta?.carRental && (
        <div className="text-xs pl-1" style={row}>
          <span style={{ color: recColor, fontWeight: 700 }}>Rental: {meta.carRental.rec}</span>
          {meta.carRental.why && <span style={{ color: T.inkDim }}> — {meta.carRental.why}</span>}
        </div>
      )}
      {pack.length > 0 && (
        <div className="text-xs pl-1" style={row}>
          <span style={{ color: T.ink, fontWeight: 700 }}>🧳 Pack:</span>{" "}
          <span style={{ color: T.inkDim }}>{pack.join(" · ")}</span>
        </div>
      )}
      {tripTotal !== null && (
        <div className="text-xs pl-1" style={row}>
          <span style={{ color: T.ink, fontWeight: 700 }}>💸 On-the-ground budget:</span>{" "}
          <span style={{ color: T.amber, fontWeight: 700 }}>≈ ${tripTotal}/person</span>
          <span style={{ color: T.inkDim }}> for {enrichedDays.length} researched day{enrichedDays.length > 1 ? "s" : ""} — food, drinks, activities & transit, before flights/hotel (rough)</span>
        </div>
      )}
    </div>
  );
}

function planningTurnstileSiteKey() {
  try { return getPublicConfig().turnstileSiteKey; }
  catch { return ""; }
}

// ---------- main ----------
export default function OffScript({ devMode = false, fetchImpl = globalThis.fetch }) {
  const {
    session,
    account,
    loading: authLoading,
    signOut,
    requireSignIn,
    refreshAccount,
  } = useAuth();
  const [form, setForm] = useState({
    city: "", surprise: false, hotel: "", startDate: "", endDate: "", startTime: "", endTime: "", males: 2, females: 2, kids: 0,
    ageRanges: ["25–29"], music: [], vibes: [], otherVibe: "", barStyles: [], dietary: [], budget: "$$", getAround: "Walk + transit", notes: "",
  });
  const [phase, setPhase] = useState("form"); // form | loading | done
  const [days, setDays] = useState([]);
  const [openStopByDay, setOpenStopByDay] = useState({});
  const previousDaysRef = useRef(days);
  const stopSummaryRefs = useRef(new Map());

  useEffect(() => {
    const previousDays = previousDaysRef.current;
    previousDaysRef.current = days;
    setOpenStopByDay((current) => reconcileOpenStops(current, previousDays, days));
  }, [days]);

  function toggleStop(dayIndex, stopIndex) {
    setOpenStopByDay((current) => toggleOpenStop(current, dayIndex, stopIndex));
  }

  function registerStopSummary(dayIndex, stopIndex, element) {
    const key = `${dayIndex}:${stopIndex}`;
    if (element) stopSummaryRefs.current.set(key, element);
    else stopSummaryRefs.current.delete(key);
  }

  function openAffectedStop(name, context = {}, options = {}) {
    const location = findAffectedStop(days, { ...context, name });
    if (!location) return false;
    const { dayIndex, stopIndex } = location;
    setOpenStopByDay((current) => ({ ...current, [dayIndex]: stopIndex }));
    return focusAndScrollStop(stopSummaryRefs.current.get(`${dayIndex}:${stopIndex}`),
      undefined,
      undefined,
      options,
    );
  }
  const [tripMeta, setTripMeta] = useState(null);
  const [autoPicked, setAutoPicked] = useState(false); // true when the current city came from the matchmaker
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(-1);
  const [generationTurnstileToken, setGenerationTurnstileToken] = useState("");
  const [generationWidgetKey, setGenerationWidgetKey] = useState(0);
  const [revisionTurnstileToken, setRevisionTurnstileToken] = useState("");
  const [revisionWidgetKey, setRevisionWidgetKey] = useState(0);
  const [tripId, setTripId] = useState(null);
  const [revisionsRemaining, setRevisionsRemaining] = useState(0);
  const [revisionDeadline, setRevisionDeadline] = useState(null);
  const [partialPreview, setPartialPreview] = useState(false);
  const [generationInFlight, setGenerationInFlight] = useState(false);
  const [revisionInFlight, setRevisionInFlight] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [checkoutBusyKey, setCheckoutBusyKey] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutNotice, setCheckoutNotice] = useState("");
  const [checkoutDelayed, setCheckoutDelayed] = useState(false);
  const [checkoutRetryKey, setCheckoutRetryKey] = useState(0);
  const pricingRef = useRef(null);
  const checkoutInFlightRef = useRef(false);
  const generationInFlightRef = useRef(false);
  const revisionInFlightRef = useRef(false);
  const currentSessionRef = useRef(session);
  const priorSessionIdentityRef = useRef(planningSessionIdentity(session));
  currentSessionRef.current = session;
  const turnstileSiteKey = devMode ? "" : planningTurnstileSiteKey();

  function clearTripAssociation() {
    setTripId(null);
    setRevisionsRemaining(0);
    setRevisionDeadline(null);
  }

  useEffect(() => {
    const nextIdentity = planningSessionIdentity(session);
    if (priorSessionIdentityRef.current !== nextIdentity) clearTripAssociation();
    priorSessionIdentityRef.current = nextIdentity;
  }, [session?.user?.id, session?.access_token]);

  useEffect(() => {
    const metadata = matchingRevisionMetadata(tripId, account?.activeTrip);
    if (!metadata) return;
    setRevisionsRemaining(metadata.revisionsRemaining);
    setRevisionDeadline(metadata.revisionDeadline);
  }, [tripId, account?.activeTrip]);

  useEffect(() => {
    if (!pricingOpen) return;
    pricingRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [pricingOpen]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const params = url.searchParams;
    const checkoutState = params.get("checkout");
    const removeCheckoutQuery = () => {
      params.delete("checkout");
      window.history.replaceState({}, "", `${url.pathname}${params.size ? `?${params}` : ""}${url.hash}`);
    };
    if (checkoutState === "cancelled") {
      removeCheckoutQuery();
      clearCheckoutAttempt(sessionStorage);
      setPricingOpen(true);
      setCheckoutDelayed(false);
      setCheckoutNotice("");
      setCheckoutError("Checkout was cancelled or closed. This return page did not add any credits.");
      return undefined;
    }
    if (checkoutState !== "success" || !session?.access_token) return undefined;

    const attempt = loadCheckoutAttempt(sessionStorage, session.user?.id || "");
    if (!attempt) {
      removeCheckoutQuery();
      clearCheckoutAttempt(sessionStorage);
      setPricingOpen(true);
      setCheckoutDelayed(false);
      setCheckoutError("");
      setCheckoutNotice("This return link could not be matched to a checkout started in this browser. Check your account balance before trying again.");
      return undefined;
    }

    let active = true;
    let timer;
    let resolveWait;
    const initiatingToken = session.access_token;
    setPricingOpen(true);
    setCheckoutError("");
    setCheckoutDelayed(false);
    setCheckoutNotice("Checking your account for a verified increase in trip credits…");

    const wait = (delay) => new Promise((resolve) => {
      resolveWait = resolve;
      timer = setTimeout(() => {
        resolveWait = null;
        resolve();
      }, delay);
    });

    void (async () => {
      const result = await reconcileCheckoutAttempt({
        attempt,
        refresh: () => refreshAccount(session),
        wait,
        isCurrent: () => active && currentSessionRef.current?.access_token === initiatingToken,
      });
      if (!active || result.status === "interrupted") return;
      if (result.status === "ready") {
        removeCheckoutQuery();
        clearCheckoutAttempt(sessionStorage);
        setCheckoutDelayed(false);
        setCheckoutNotice("Your account balance increased. Your new trip credits are ready.");
        return;
      }
      setCheckoutDelayed(true);
      setCheckoutNotice("We have not detected new credits yet. Checkout may still be processing; no purchase has been confirmed by this page.");
    })();

    return () => {
      active = false;
      clearTimeout(timer);
      resolveWait?.();
    };
  }, [session?.access_token, session?.user?.id, refreshAccount, checkoutRetryKey]);

  async function chooseTripPackage(packageKey) {
    if (!session?.access_token || checkoutInFlightRef.current) return;
    checkoutInFlightRef.current = true;
    const initiatingSession = session;
    setCheckoutBusyKey(packageKey);
    setCheckoutError("");
    setCheckoutNotice("");
    try {
      const checkoutBaselineAccount = await refreshAccount(initiatingSession);
      if (currentSessionRef.current?.access_token !== initiatingSession.access_token) {
        throw new Error("Your account changed before checkout opened. Please try again.");
      }
      const checkoutBaseline = Number(checkoutBaselineAccount?.balance?.total);
      if (!Number.isInteger(checkoutBaseline) || checkoutBaseline < 0) {
        throw new Error("Your credit balance could not be verified. Please try again.");
      }
      const result = await authenticatedFetch(fetchImpl, session, "/api/checkout/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ packageKey }),
      });
      if (currentSessionRef.current?.access_token !== initiatingSession.access_token) {
        throw new Error("Your account changed before checkout opened. Please try again.");
      }
      if (!isTrustedStripeCheckoutUrl(result?.url)) throw new Error("Checkout returned an unsafe address.");
      saveCheckoutAttempt(sessionStorage, {
        baseline: checkoutBaseline,
        userId: initiatingSession.user?.id || "",
        startedAt: Date.now(),
      });
      window.location.href = result.url;
    } catch (checkoutFailure) {
      clearCheckoutAttempt(sessionStorage);
      setCheckoutError(checkoutFailure?.message || "Checkout could not open. Please try again.");
    } finally {
      checkoutInFlightRef.current = false;
      setCheckoutBusyKey("");
    }
  }

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (k, v) => setForm((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const toggleDietary = (v) =>
    setForm((f) => {
      if (v === "No restrictions") return { ...f, dietary: f.dietary.includes(v) ? [] : ["No restrictions"] };
      const next = f.dietary.includes(v) ? f.dietary.filter((x) => x !== v) : [...f.dietary.filter((x) => x !== "No restrictions"), v];
      return { ...f, dietary: next };
    });

  const showMusic = form.vibes.some((v) => CLUB_TRIGGERS.includes(v));
  const showBarStyle = form.vibes.some((v) => BAR_TRIGGERS.includes(v));
  const showDietary = form.vibes.some((v) => FOOD_TRIGGERS.includes(v));

  const canGo = (form.city.trim() || form.surprise) && form.startDate && form.endDate && form.endDate >= form.startDate;
  const hasRevisionAccess = revisionIsEligible({
    tripId,
    revisionsRemaining,
    revisionDeadline,
  });
  const canRequestRevision = hasRevisionAccess && !revisionInFlight;
  const manualMutationLocked = generationInFlight || revisionInFlight;

  // ---------- 📍 live mode: turns the plan into a during-the-trip companion ----------
  const [live, setLive] = useState(false);
  const [nowTick, setNowTick] = useState(0);
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setNowTick(Date.now()), 60000);
    return () => clearInterval(t);
  }, [live]);

  // live-mode derivation (nowTick re-runs this every minute while live)
  void nowTick;
  const todayStr = new Date().toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });
  const liveDayIdx = live ? days.findIndex((d) => d.date === todayStr) : -1;
  const liveReady = liveDayIdx >= 0 && days[liveDayIdx]?.enriched === true;
  let liveStopIdx = -1, liveNext = null;
  if (live && liveReady) {
    const n = new Date();
    const nowMin = n.getHours() * 60 + n.getMinutes() + (n.getHours() < 5 ? 1440 : 0);
    days[liveDayIdx].stops.forEach((x, j) => { const m = stopMinutes(x.time); if (m !== null && m <= nowMin) liveStopIdx = j; });
    const nj = liveStopIdx + 1;
    if (liveStopIdx === -1) liveNext = { ...days[liveDayIdx].stops[0], j: 0 };
    else if (nj < days[liveDayIdx].stops.length) liveNext = { ...days[liveDayIdx].stops[nj], j: nj };
  }

  // ---------- sharing ----------
  const [shareState, setShareState] = useState("idle"); // idle | working | shared | copied | error
  const [shareCode, setShareCode] = useState("");
  const [shareText, setShareText] = useState("");
  const [loadCode, setLoadCode] = useState("");
  const [loadErr, setLoadErr] = useState("");
  const [loadingCode, setLoadingCode] = useState(false);

  function makeCode() {
    const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
    let c = "";
    for (let i = 0; i < 6; i++) c += abc[Math.floor(Math.random() * abc.length)];
    return c;
  }

  function tripToText(code) {
    const head = `🌆 OFFSCRIPT — ${form.city} · ${form.startDate} → ${form.endDate}\n👥 ${form.males} guys · ${form.females} girls${form.kids > 0 ? ` · ${form.kids} kids` : ""} · ${form.budget}`;
    const body = days.map((d, i) => {
      const stops = (d.stops || []).map((s, j) => {
        const v = votes[venueKey(s.name)] || 0;
        const mark = v >= 2 ? " ⭐ group favorite" : v > 0 ? ` 👍${v}` : "";
        return `  ${s.time}  ${TYPE_ICON[s.type] || "📍"} ${s.name}${s.area ? ` (${s.area})` : ""}${s.rez ? ` · 📅 ${s.rez}` : ""}${mark}`;
      }).join("\n");
      return `\nDay ${i + 1} · ${d.date} — ${d.theme}${d.wx ? ` · ${d.wx.s} ${d.wx.t}` : ""}\n${stops}`;
    }).join("\n");
    const tail = code
      ? `\n\n🎟️ Trip code: ${code}\nOpen OffScript and enter this code to see the full interactive plan — maps, links, transit & alternatives.`
      : "";
    return `${head}\n${body}${tail}`;
  }

  async function shareTrip() {
    setShareState("working");
    let code = "";
    // save the full trip to the artifact's shared storage so anyone with the code can load it
    try {
      if (typeof window !== "undefined" && window.storage) {
        code = makeCode();
        const payload = JSON.stringify({ form: { ...form }, tripMeta, days: cleanDays(days), savedAt: Date.now() });
        const w = await window.storage.set(`trip:${code}`, payload, true);
        if (!w) throw new Error("write not confirmed");
        // read-back verification — never hand out a code that can't be loaded
        const rb = await window.storage.get(`trip:${code}`, true);
        if (!rb || !rb.value || JSON.parse(rb.value).savedAt == null) throw new Error("read-back failed");
      }
    } catch (e) { console.error("shared storage failed:", e); code = ""; }
    setShareCode(code);
    if (code) { setActiveCode(code); setVotes({}); setMyVotes({}); setClaims({}); }
    const text = tripToText(code);
    setShareText(text);
    // native share sheet first (mobile), clipboard as fallback
    try {
      if (navigator.share) { await navigator.share({ title: `OffScript — ${form.city}`, text }); setShareState("shared"); return; }
    } catch (e) { if (e && e.name === "AbortError") { setShareState(code ? "shared" : "idle"); return; } }
    try { await navigator.clipboard.writeText(text); setShareState("copied"); }
    catch { setShareState("error"); }
  }

  function activateDevTrip() {
    const m = devMockTrip();
    setForm((f) => ({ ...f, ...m.form }));
    setTripMeta(m.tripMeta); setDays(m.days);
    clearTripAssociation(); setPartialPreview(false);
    setError(""); setPhase("done"); setShareState("idle"); setShareCode(""); setActiveCode("DEV");
    setLoadCode("DEV"); setLoadErr(""); setLoadingCode(false);
  }

  async function loadTrip() {
    const code = loadCode.trim().toUpperCase();
    if (!canOpenTripCode(code)) return;
    if (code === "DEV") {
      if (!devMode) {
        setLoadErr("DEV diagnostics are available only from the exact ?t=DEV preview link.");
        setLoadingCode(false);
        return;
      }
      activateDevTrip();
      return;
    }
    setLoadErr(""); setLoadingCode(true);
    try {
      if (!window.storage) throw new Error("Shared trips aren't available here");
      const res = await window.storage.get(`trip:${code}`, true);
      const data = JSON.parse(res.value);
      if (!Array.isArray(data.days) || !data.days.length) throw new Error("bad data");
      setForm((f) => ({ ...f, ...data.form }));
      setTripMeta(data.tripMeta || null);
      setDays(data.days);
      clearTripAssociation(); setPartialPreview(false);
      setError(""); setPhase("done"); setShareState("idle"); setShareCode("");
      setActiveCode(code);
      refreshVotes(code); refreshClaims(code);
    } catch (e) {
      setLoadErr(!window.storage
        ? "Shared trips don't work in this preview — they need the published app."
        : "Couldn't find that trip code here. Check for typos — and note codes only work on the same published app they were created on.");
    }
    setLoadingCode(false);
  }

  // ---------- group voting (shared storage, keyed by trip code) ----------
  const [activeCode, setActiveCode] = useState("");
  const [tripAlert, setTripAlert] = useState(null);
  const [votes, setVotes] = useState({});
  const [claims, setClaims] = useState({});
  const [myName, setMyName] = useState("");
  const [actuals, setActuals] = useState({});
  const [myVotes, setMyVotes] = useState({});
  const canVote = activeCode === "DEV" || (!!activeCode && typeof window !== "undefined" && !!window.storage);

  useEffect(() => {
    if (devMode && activeCode !== "DEV") activateDevTrip();
  }, [devMode, activeCode]);

  useEffect(() => {
    let cancelled = false;

    if (!activeCode) {
      setTripAlert(null);
      return () => { cancelled = true; };
    }

    if (activeCode === "DEV") {
      setTripAlert({
        at: 1,
        changed: [{ name: "Dinner Mock", note: "Mock hours changed", dayIndex: 0, stopIndex: 2 }],
      });
      return () => { cancelled = true; };
    }

    loadTripAlert(activeCode).then((value) => {
      if (cancelled || !value) return;
      let dismissed = false;
      try {
        dismissed = localStorage.getItem(alertDismissalKey(activeCode, value.at)) === "1";
      } catch {
        // Private browsing may disable storage; the alert can still be shown safely.
      }
      setTripAlert(dismissed ? null : value);
    });

    return () => { cancelled = true; };
  }, [activeCode]);

  async function refreshVotes(code = activeCode) {
    if (!code || !window.storage) return;
    try {
      const r = await window.storage.get(`votes:${code}`, true);
      setVotes(JSON.parse(r.value) || {});
    } catch { setVotes({}); }
  }

  async function refreshClaims(code = activeCode) {
    if (!code || !window.storage) return;
    try { const r = await window.storage.get(`claims:${code}`, true); setClaims(JSON.parse(r.value) || {}); } catch { setClaims({}); }
  }

  async function claimStop(vid, venueName) {
    if (!canVote) return;
    let name = myName;
    if (!name) { name = (window.prompt(`Who's handling ${venueName}? (your name)`) || "").trim().slice(0, 18); if (!name) return; setMyName(name); }
    const mine = claims[vid] === name;
    setClaims((c) => { const n = { ...c }; if (mine) delete n[vid]; else n[vid] = name; return n; });
    try {
      let cur = {};
      try { const r = await window.storage.get(`claims:${activeCode}`, true); cur = JSON.parse(r.value) || {}; } catch {}
      if (mine) delete cur[vid]; else cur[vid] = name;
      await window.storage.set(`claims:${activeCode}`, JSON.stringify(cur), true);
    } catch (e) { console.error("claim sync failed:", e); }
  }

  function logSpend(vid, venueName) {
    const v = window.prompt(`What did you actually spend at ${venueName}?`);
    if (v == null) return;
    const num = parseFloat(String(v).replace(/[^\d.]/g, ""));
    if (isNaN(num)) return;
    setActuals((a) => ({ ...a, [vid]: num }));
  }

  function voteRebuildDay(i) {
    const keep = days[i].stops.filter((s) => (votes[venueKey(s.name)] || 0) >= 2).map((s) => s.name);
    if (!keep.length || keep.length === days[i].stops.length) return;
    applyTweak(`Rebuild day ${i + 1}: KEEP exactly these group favorites at similar times — ${keep.join(", ")} — and replace every other day-${i + 1} stop with better nearby picks.`);
  }

  async function voteStop(vid) {
    if (!canVote) return;
    const delta = myVotes[vid] ? -1 : 1;
    setMyVotes((v) => ({ ...v, [vid]: !v[vid] }));
    setVotes((v) => ({ ...v, [vid]: Math.max(0, (v[vid] || 0) + delta) }));
    try {
      let cur = {};
      try { const r = await window.storage.get(`votes:${activeCode}`, true); cur = JSON.parse(r.value) || {}; } catch {}
      cur[vid] = Math.max(0, (cur[vid] || 0) + delta);
      await window.storage.set(`votes:${activeCode}`, JSON.stringify(cur), true);
    } catch (e) { console.error("vote sync failed:", e); }
  }

  function publishPlanningCompletion(result) {
    setTripId(result.tripId);
    setRevisionsRemaining(result.revisionsRemaining);
    setRevisionDeadline(result.revisionDeadline);
    void refreshAccount(currentSessionRef.current).catch(() => {});
  }

  function resetToPlanner() {
    setPhase("form");
    setDays([]);
    setTripMeta(null);
    setPartialPreview(false);
    clearTripAssociation();
    setError("");
  }

  function returnToTripForm() {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    setPhase("form");
  }

  function planningSessionChangedError() {
    return Object.assign(new Error("Your account changed while planning. The result stayed with the account that started it."), {
      code: "PLANNING_SESSION_CHANGED",
    });
  }

  // run a generator; if the very first call of the session fails, run the connection doctor once and retry
  async function withDoctor(fn, requestContext) {
    try { return await fn(requestContext); }
    catch (e) {
      if (ACTIVE_MODEL) throw e;
      await findWorkingConfig(setProgress, requestContext);
      return await fn(requestContext);
    }
  }

  async function build() {
    if (!beginPlanningOperation(generationInFlightRef)) return;
    setGenerationInFlight(true);
    const initiatingSession = session;
    const initiatingIdentity = planningSessionIdentity(initiatingSession);
    try {
      if (!requireSignIn()) return;
      if (!generationTurnstileToken) {
        setError("Complete the human check before building your itinerary.");
        return;
      }
      const turnstileToken = generationTurnstileToken;
      setGenerationTurnstileToken("");
      setGenerationWidgetKey((key) => key + 1);
      let planningJob;
      try {
        planningJob = await startPlanningJob(
          fetch,
          initiatingSession,
          { kind: "initial" },
          turnstileToken,
        );
      } catch (e) {
        setError(e.message || "Planning could not be started.");
        return;
      }
    const requestContext = { accessToken: initiatingSession.access_token, jobId: planningJob.jobId };
    let completed = false;
    let planSnapshot = null;
    let planMeta = null;
    clearTripAssociation(); setPartialPreview(false);
    setError(""); setDays([]); setTripMeta(null); setPhase("loading");
    setShareState("idle"); setShareCode(""); setShareText("");
    setActiveCode(""); setVotes({}); setMyVotes({});
    // trip already underway? plan from today, and from this hour if it starts today
    const todayISO = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    const planStart = form.startDate < todayISO && form.endDate >= todayISO ? todayISO : form.startDate;
    const dateList = datesBetween(planStart, form.endDate);
    let effForm = form;
    if (planStart !== form.startDate) effForm = { ...effForm, startDate: planStart };
    if (planStart === todayISO && !effForm.startTime) {
      const now = new Date();
      effForm = { ...effForm, startTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}` };
    }
    if (effForm !== form) setForm(effForm);
    // taste memory -> soft prompt signal for this build
    TASTE_HINT = "";
    try {
      if (window.storage) {
        const t = JSON.parse((await window.storage.get("taste:v1")).value) || {};
        TASTE_HINT = [
          t.liked?.length ? `often swaps TO places like ${t.liked.slice(-6).join(", ")}` : "",
          t.avoid?.length ? `swapped AWAY from ${t.avoid.slice(-6).join(", ")}` : "",
        ].filter(Boolean).join("; ");
      }
    } catch {}
    try {
      // PHASE 0 — pick a city if they're just exploring (re-rolls if the last one was auto-picked)
      if (form.surprise && (!form.city.trim() || autoPicked)) {
        setProgress("🎲 Picking your perfect city for those dates…");
        const pick = await withDoctor((context) => pickCityCall(form, context), requestContext);
        effForm = { ...effForm, city: pick.city };
        setForm(effForm);
        setAutoPicked(true);
        planMeta = { cityWhy: pick.why };
        setTripMeta(planMeta);
      }

      // PHASE 1 — architect the trip in ≤5-day parts (keeps each response inside the token cap)
      const chunks = [];
      for (let c = 0; c < dateList.length; c += 5) chunks.push(dateList.slice(c, c + 5));
      let skel = null;
      const avoidAll = [];
      for (let c = 0; c < chunks.length; c++) {
        setProgress(chunks.length > 1
          ? `🧠 Designing your ${dateList.length}-day ${effForm.city} trip — part ${c + 1} of ${chunks.length}…`
          : `🧠 Designing your ${dateList.length}-day ${effForm.city} trip — venues, neighborhoods, events, weather…`);
        const part = await withDoctor(
          (context) => architectTrip({ form: effForm, dateList: chunks[c], avoidNames: avoidAll }, context),
          requestContext,
        );
        avoidAll.push(...part.days.flatMap((d) => d.stops.map((st) => st.name)));
        skel = skel ? { ...skel, days: [...skel.days, ...part.days] } : part;
      }
      planMeta = { ...(planMeta || {}), carRental: skel.carRental, stayArea: skel.stayArea };
      setTripMeta(planMeta);
      setDays(skel.days);
      setPhase("done"); // skeleton renders immediately; details stream in below

      // PHASE 2 — deep-research days through a bounded worker pool (3 at a time, avoids burst throttling)
      const queue = skel.days.map((d, i) => ({ d, i }));
      const results = {};
      const worker = async () => {
        while (queue.length) {
          const { d, i } = queue.shift();
          try {
            const { stops, phr, live } = await enrichDay(
              { form: effForm, day: d, dayNum: i + 1, totalDays: skel.days.length },
              requestContext,
            );
            results[i] = { ...d, stops, live, enriched: true };
            setDays((ds) => ds.map((x, j) => (j === i && x.enriched === false ? { ...x, stops, phr: phr || x.phr, live, enriched: true } : x)));
          } catch (e) {
            console.error(`Day ${i + 1} enrichment failed:`, e);
            setDays((ds) => ds.map((x, j) => (j === i && x.enriched === false ? { ...x, enriched: "failed" } : x)));
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(3, queue.length) }, worker));
      const finalDays = skel.days.map((d, i) => results[i] || { ...d, enriched: "failed" });
      planSnapshot = {
        form: effForm,
        days: cleanDays(finalDays),
        meta: planMeta,
      };
    } catch (e) {
      // architect failed entirely — fall back to the proven one-day-at-a-time pipeline
      console.error("Trip architect failed, falling back to sequential:", e);
      if (!effForm.city.trim()) {
        setPhase("form");
        setError(e.message || "Couldn't pick a city — try entering one.");
        await releasePlanningJob(fetch, initiatingSession, planningJob.jobId, "INITIAL_PLANNING_FAILED").catch(() => {});
        return;
      }
      const built = [];
      try {
        for (let i = 0; i < dateList.length; i++) {
          setProgress(`Day ${i + 1} of ${dateList.length} — ${LOADING_LINES[i % LOADING_LINES.length]}`);
          const avoid = built.flatMap((d) => d.stops.map((s) => s.name));
          const day = await generateSingleDay(
            { form: effForm, date: dateList[i], dayNum: i + 1, totalDays: dateList.length, avoid },
            requestContext,
          );
          built.push(day);
          setDays([...built]);
        }
        setPhase("done");
        planSnapshot = { form: effForm, days: cleanDays(built), meta: planMeta };
      } catch (e2) {
        console.error(e2);
        if (built.length) {
          setPhase("done");
          setPartialPreview(true);
          setError("Some days couldn't be planned. Return to the planner to retry the full trip.");
        }
        else { setPhase("form"); setError(e2.message || "Unknown error — try again in a moment."); }
      }
    }
    try {
      if (!planningSessionIsCurrent(initiatingIdentity, currentSessionRef.current)) {
        throw planningSessionChangedError();
      }
      if (planSnapshot) {
        const result = await completePlanningJob(
          fetch,
          initiatingSession,
          planningJob.jobId,
          planSnapshot,
        );
        completed = true;
        if (!planningSessionIsCurrent(initiatingIdentity, currentSessionRef.current)) {
          throw planningSessionChangedError();
        }
        publishPlanningCompletion(result);
        setPartialPreview(false);
        saveToHistory(planSnapshot.form, planSnapshot.days, planSnapshot.meta);
      }
    } catch (e) {
      setDays([]);
      setTripMeta(null);
      setPhase("form");
      setError(e.message || "The itinerary could not be saved. Please try again.");
    } finally {
      if (!completed) {
        await releasePlanningJob(
          fetch,
          initiatingSession,
          planningJob.jobId,
          "INITIAL_PLANNING_FAILED",
        ).catch(() => {});
      }
    }
    } finally {
      endPlanningOperation(generationInFlightRef);
      setGenerationInFlight(false);
    }
  }

  async function runRevisionJob(operation) {
    if (!beginPlanningOperation(revisionInFlightRef)) {
      throw new Error("A revision is already in progress.");
    }
    setRevisionInFlight(true);
    const initiatingSession = session;
    const initiatingIdentity = planningSessionIdentity(initiatingSession);
    try {
      if (!requireSignIn()) throw new Error("Sign in to revise this trip.");
      if (!tripId) throw new Error("Build an itinerary before requesting a revision.");
      if (!revisionIsEligible({ tripId, revisionsRemaining, revisionDeadline })) {
        throw new Error("The revision window for this trip has ended.");
      }
      if (!revisionTurnstileToken) {
        throw new Error("Complete the human check before requesting a revision.");
      }
      const turnstileToken = revisionTurnstileToken;
      setRevisionTurnstileToken("");
      setRevisionWidgetKey((key) => key + 1);
      const planningJob = await startPlanningJob(
        fetch,
        initiatingSession,
        { kind: "revision", tripId },
        turnstileToken,
      );
      const requestContext = { accessToken: initiatingSession.access_token, jobId: planningJob.jobId };
      let completed = false;
      try {
      const nextDays = await operation(requestContext);
        if (!planningSessionIsCurrent(initiatingIdentity, currentSessionRef.current)) {
          throw planningSessionChangedError();
        }
        const result = await completePlanningJob(fetch, initiatingSession, planningJob.jobId, {
          form,
          days: cleanDays(nextDays),
          meta: tripMeta,
        });
        completed = true;
        if (!planningSessionIsCurrent(initiatingIdentity, currentSessionRef.current)) {
          throw planningSessionChangedError();
        }
        publishPlanningCompletion(result);
        setDays(nextDays);
        return nextDays;
      } catch (error) {
        if (!completed) {
          const failureCode = /^[A-Za-z0-9_]{1,80}$/.test(error?.code || "")
            ? error.code
            : "REVISION_FAILED";
          await releasePlanningJob(fetch, initiatingSession, planningJob.jobId, failureCode).catch(() => {});
        }
        throw error;
      }
    } finally {
      endPlanningOperation(revisionInFlightRef);
      setRevisionInFlight(false);
    }
  }

  async function refreshDay(i) {
    setRefreshing(i); setError("");
    try {
      await runRevisionJob(async (requestContext) => {
        const avoid = days.flatMap((d) => d.stops.map((s) => s.name));
        const fresh = await generateSingleDay(
          { form, date: days[i].date, dayNum: i + 1, totalDays: days.length, avoid },
          requestContext,
        );
        const prev = { ...days[i] }; delete prev.prev; delete prev.fromRefresh;
        return days.map((d, j) => (j === i ? { ...fresh, fromRefresh: true, prev } : d));
      });
    } catch (e) {
      setError(`Refresh failed (${e.message || "unknown"}) — try again.`);
    }
    setRefreshing(-1);
  }

  // 🧭 day compare: flip between the fresh re-roll and the version it replaced; keep = commit
  function compareSwap(i) {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    setDays((ds) => ds.map((d, j) => {
      if (j !== i || !d.prev) return d;
      const cur = { ...d }; delete cur.prev;
      return { ...d.prev, prev: cur };
    }));
  }
  function keepVersion(i) {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    setDays((ds) => ds.map((d, j) => {
      if (j !== i || !d.prev) return d;
      const kept = { ...d }; delete kept.prev;
      return kept;
    }));
  }

  // promote an alternative into the plan; the original drops into its place (fully reversible, zero API cost)
  function swapAlt(dayIdx, stopIdx, altIdx) {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    const _cur = days[dayIdx]?.stops?.[stopIdx];
    const _alt = _cur?.alt?.[altIdx];
    if (_cur && _alt?.n) recordTaste(_cur.name, _alt.n); // fire-and-forget taste signal
    setDays((ds) => ds.map((d, i) => {
      if (i !== dayIdx) return d;
      const stops = d.stops.map((s, j) => {
        if (j !== stopIdx) return s;
        const alt = (s.alt || [])[altIdx];
        if (!alt) return s;
        const demoted = { n: s.name, a: s.area, b: "original pick" };
        const newAlts = (s.alt || []).map((x, k) => (k === altIdx ? demoted : x));
        return {
          ...s,
          name: alt.n, area: alt.a || s.area,
          why: alt.b ? `Your swap — ${alt.b}` : "Swapped in by you",
          buzz: "Your pick", tip: "", w: undefined, ig: undefined, top: undefined, rez: undefined,
          route: s.type === "walk" ? undefined : s.route,
          alt: newAlts,
        };
      });
      return { ...d, stops, edited: true };
    }));
  }

  // one cheap call: fetch real researched details for a single stop (used after swaps)
  const [researchingStop, setResearchingStop] = useState(null);
  async function researchStop(i, j) {
    setResearchingStop(`${i}-${j}`); setError("");
    try {
      await runRevisionJob(async (requestContext) => {
        const cur = days[i].stops[j];
        const { stop } = await withDoctor(
          (context) => enrichStop({ form, day: days[i], stop: cur, dayNum: i + 1 }, context),
          requestContext,
        );
        return days.map((d, x) => x !== i ? d : {
          ...d,
          stops: d.stops.map((s, y) => (y === j
            ? { ...stop, time: s.time, type: s.type, go: s.go, prevSelf: { ...s, prevSelf: undefined } }
            : s)),
        });
      });
    } catch (e) {
      setError(`Stop research failed (${e.message || "unknown"}) — try again.`);
    }
    setResearchingStop(null);
  }

  function undoStop(i, j) {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    setDays((ds) => ds.map((d, x) => x !== i ? d : { ...d, stops: d.stops.map((s, y) => (y === j && s.prevSelf ? s.prevSelf : s)) }));
  }

  // reorder: move a venue to an earlier/later time slot (times stay anchored; venues move)
  function moveStop(i, j, dir) {
    if (planningMutationIsLocked(generationInFlightRef, revisionInFlightRef)) return;
    setDays((ds) => ds.map((d, x) => {
      if (x !== i) return d;
      return moveStopWithinDay(d, j, dir);
    }));
  }

  // ✨ fix an edited day: one call re-times + rebuilds the transit chain
  const [fixing, setFixing] = useState(-1);
  async function fixDay(i) {
    setFixing(i); setError("");
    try {
      await runRevisionJob(async (requestContext) => {
        const fixed = await withDoctor(
          (context) => fixDayCall({ form, day: days[i] }, context),
          requestContext,
        );
        return days.map((d, x) => x !== i ? d : {
          ...d,
          edited: false,
          stops: d.stops.map((s, y) => ({
            ...s,
            time: fixed[y]?.time || s.time,
            go: fixed[y]?.go || s.go,
          })),
        });
      });
    } catch (e) {
      setError(`Couldn't fix the day (${e.message || "unknown"}) — try again.`);
    }
    setFixing(-1);
  }


  // 💬 natural-language tweaks — one architect-lite call patches affected days, then re-researches them
  const [tweakNote, setTweakNote] = useState("");
  const [tweaking, setTweaking] = useState(false);
  async function applyTweak(note) {
    const n = (note || "").trim();
    if (!n || tweaking || refreshing !== -1) return;
    setTweaking(true); setError("");
    try {
      await runRevisionJob(async (requestContext) => {
        const patch = await withDoctor(
          (context) => tweakCall({ form, days, note: n }, context),
          requestContext,
        );
        const idxs = patch.map((p) => p.i - 1);
        let next = days.map((d, x) => {
          const ch = patch.find((p) => p.i - 1 === x);
          if (!ch) return d;
          return { ...d, theme: ch.theme || d.theme, edited: false, enriched: false, stops: (ch.stops || []).map((st) => ({ time: st.t, name: st.n, type: st.k, area: st.a })) };
        });
        for (const x of idxs) {
          try {
            const { stops, live: lv } = await enrichDay(
              { form, day: next[x], dayNum: x + 1, totalDays: next.length },
              requestContext,
            );
            next = next.map((d, y) => (y === x ? { ...d, stops, live: lv, enriched: true } : d));
          } catch (e) {
            console.error(`Tweak enrich day ${x + 1} failed:`, e);
            next = next.map((d, y) => (y === x ? { ...d, enriched: "failed" } : d));
          }
        }
        return next;
      });
      setTweakNote("");
    } catch (e) {
      setError(`Couldn't apply that tweak (${e.message || "unknown"}) — try rephrasing.`);
    }
    setTweaking(false);
  }
  const RAIN_RE = /(rain|storm|shower|drizzle|🌧|⛈|🌦)/i;
  function rainproofDay(i) {
    applyTweak(`Day ${i + 1} forecast is rainy — make day ${i + 1} indoor-friendly: swap outdoor/park/rooftop stops for excellent indoor alternatives that keep the day's vibe.`);
  }

  // ---------- trip history (personal storage — survives closing the tab) ----------
  const [historyList, setHistoryList] = useState([]);
  useEffect(() => {
    (async () => {
      try {
        if (!window.storage) return;
        const r = await window.storage.get("history:list");
        setHistoryList(JSON.parse(r.value) || []);
      } catch {}
    })();
  }, []);

  async function saveToHistory(f, daysArr, meta) {
    try {
      if (typeof window === "undefined" || !window.storage || !daysArr?.length) return;
      const id = makeCode();
      await window.storage.set(`history:${id}`, JSON.stringify({ form: f, tripMeta: meta || null, days: cleanDays(daysArr), savedAt: Date.now() }));
      let list = [];
      try { const r = await window.storage.get("history:list"); list = JSON.parse(r.value) || []; } catch {}
      list.unshift({ id, city: f.city, s: f.startDate, e: f.endDate });
      const keep = list.slice(0, 5), drop = list.slice(5);
      await window.storage.set("history:list", JSON.stringify(keep));
      for (const d of drop) { try { await window.storage.delete(`history:${d.id}`); } catch {} }
      setHistoryList(keep);
    } catch (e) { console.error("history save failed:", e); }
  }

  async function loadFromHistory(id) {
    try {
      const r = await window.storage.get(`history:${id}`);
      const data = JSON.parse(r.value);
      if (!Array.isArray(data.days) || !data.days.length) throw new Error("bad data");
      setForm((f) => ({ ...f, ...data.form }));
      setTripMeta(data.tripMeta || null);
      setDays(data.days);
      clearTripAssociation(); setPartialPreview(false);
      setError(""); setPhase("done"); setShareState("idle"); setShareCode("");
      setActiveCode(""); setVotes({}); setMyVotes({});
    } catch {
      setError("Couldn't load that trip — it may have been pruned.");
    }
  }

  return (
    <div data-testid="offscript-app" className="min-h-screen" style={{ background: `radial-gradient(1200px 600px at 80% -10%, #2A1B4D 0%, ${T.night} 55%)`, color: T.ink }}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Unbounded:wght@500;800&family=Space+Grotesk:wght@400;500;700&display=swap');
        input[type=date]::-webkit-calendar-picker-indicator{filter:invert(0.8)}
        @keyframes pulseDot{0%,100%{opacity:.3}50%{opacity:1}}
        @keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
        @keyframes drift1{from{transform:translate(0,0) scale(1)}to{transform:translate(60px,40px) scale(1.15)}}
        @keyframes drift2{from{transform:translate(0,0) scale(1.1)}to{transform:translate(-50px,-30px) scale(1)}}
        .rise{animation:rise .55s cubic-bezier(.22,1,.36,1) both}
        .balance{text-wrap:balance}
        input:focus-visible,button:focus-visible,a:focus-visible{outline:3px solid #B5A4FF;outline-offset:3px}
        .stop-card-shell{overflow:hidden;border:1px solid rgba(139,108,255,.22);border-radius:16px;background:rgba(28,22,48,.86);transition:border-color .18s ease,box-shadow .18s ease,transform .18s ease}
        .stop-card-shell:hover{border-color:rgba(139,108,255,.48);transform:translateY(-1px)}
        .stop-card-shell[data-accent="live"]{border-color:#FF6B4A;box-shadow:0 0 0 1px rgba(255,107,74,.25),0 10px 28px rgba(255,107,74,.15)}
        .stop-card-shell[data-accent="favorite"]{border-color:rgba(255,194,75,.54);box-shadow:0 0 0 1px rgba(255,194,75,.15),0 8px 24px rgba(255,194,75,.1)}
        .stop-card-summary{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:14px;width:100%;min-height:72px;padding:14px 16px;border:0;background:linear-gradient(120deg,rgba(139,108,255,.08),rgba(255,107,74,.035));color:#F2EDFF;text-align:left;cursor:pointer;font-family:'Space Grotesk',sans-serif}
        .stop-card-summary:hover{background:linear-gradient(120deg,rgba(139,108,255,.15),rgba(255,107,74,.07))}
        .stop-card-summary__main{display:flex;min-width:0;flex-direction:column;gap:3px}
        .stop-card-summary__eyebrow{color:#FFC24B;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
        .stop-card-summary__title{overflow:hidden;color:#F2EDFF;font-size:17px;font-weight:700;text-overflow:ellipsis;white-space:nowrap}
        .stop-card-summary__meta{overflow:hidden;color:#A79DC9;font-size:11px;text-overflow:ellipsis;text-transform:capitalize;white-space:nowrap}
        .stop-card-summary__badges{display:flex;max-width:310px;align-items:center;justify-content:flex-end;flex-wrap:wrap;gap:5px}
        .stop-card-badge{display:inline-flex;align-items:center;min-height:24px;padding:2px 7px;border-radius:999px;color:#A79DC9;font-size:10px;font-weight:700;white-space:nowrap}
        .stop-card-badge--reserved:empty{min-width:24px;padding:0;visibility:hidden}
        .stop-card-summary__chevron{display:grid;width:44px;height:44px;place-items:center;border:1px solid rgba(139,108,255,.25);border-radius:12px;color:#B5A4FF;font-size:20px;transition:transform .18s ease,background .18s ease}
        .stop-card-shell.is-expanded .stop-card-summary__chevron{transform:rotate(180deg);background:rgba(139,108,255,.12)}
        .stop-card-details{padding:16px;border-top:1px solid rgba(139,108,255,.18);animation:stopDetailsIn .18s ease both}
        @keyframes stopDetailsIn{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
        @media (max-width:640px){.stop-card-summary{grid-template-columns:minmax(0,1fr) 44px;gap:9px;padding:12px}.stop-card-summary__badges{grid-column:1/-1;grid-row:2;max-width:none;justify-content:flex-start}.stop-card-summary__chevron{grid-column:2;grid-row:1}.stop-card-summary__title{font-size:15px}.stop-card-details{padding:12px}}
        @media (prefers-reduced-motion: reduce){*{animation:none!important;transition:none!important}}
        @media print{
          .no-print,details,a[target]{display:none!important}
          *{color:#111!important;background:transparent!important;border-color:#bbb!important;box-shadow:none!important;animation:none!important;filter:none!important;backdrop-filter:none!important;text-shadow:none!important}
          body{background:#fff!important}
          .print-day{page-break-after:always}
          .print-day:last-child{page-break-after:auto}
          .stop-card{break-inside:avoid}
          .rail-line{display:none!important}
          .flex-1{flex:0 0 auto!important}
          .min-h-screen{min-height:0!important}
        }`}</style>

      {/* ambient aurora — GPU-cheap, behind everything */}
      <div aria-hidden="true" className="no-print" style={{ position: "fixed", inset: 0, overflow: "hidden", zIndex: 0, pointerEvents: "none" }}>
        <div style={{ position: "absolute", top: "-18%", right: "-12%", width: "55vw", height: "55vw", maxWidth: 640, maxHeight: 640, borderRadius: "50%", background: "radial-gradient(circle, rgba(255,107,74,0.22), transparent 65%)", filter: "blur(60px)", animation: "drift1 26s ease-in-out infinite alternate" }} />
        <div style={{ position: "absolute", bottom: "-22%", left: "-15%", width: "60vw", height: "60vw", maxWidth: 700, maxHeight: 700, borderRadius: "50%", background: "radial-gradient(circle, rgba(139,108,255,0.20), transparent 65%)", filter: "blur(70px)", animation: "drift2 34s ease-in-out infinite alternate" }} />
      </div>

      <div data-testid="app-content" className="max-w-2xl mx-auto px-4 py-8" style={{ position: "relative", zIndex: 1 }}>
        {/* header */}
        <div className="mb-8 rise">
          <div className="flex items-start justify-between gap-3">
            <div style={{ minWidth: 0 }}>
              <div className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full mb-3"
                style={{ background: "rgba(139,108,255,0.12)", border: "1px solid rgba(139,108,255,0.35)", color: "#C9BCFF", fontFamily: "'Space Grotesk',sans-serif", backdropFilter: "blur(8px)" }}>
                ✦ Researched live from the web
              </div>
              <div className="balance" style={{ fontFamily: "'Unbounded',sans-serif", fontWeight: 800, letterSpacing: "-0.02em", fontSize: "clamp(2rem, 6vw, 3.25rem)", lineHeight: 1.05 }}>
                OFF<span style={{ background: "linear-gradient(90deg,#FF6B4A,#8B6CFF)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent" }}>SCRIPT</span>
                <span className="text-xs ml-2 align-middle" style={{ color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif", fontWeight: 400, letterSpacing: "normal" }}>v30</span>
              </div>
              <p className="text-sm mt-2" style={{ color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif", maxWidth: "58ch" }}>
                One-of-a-kind city itineraries, researched live from X, Reddit & the web — new openings and what locals actually do.
              </p>
            </div>
            <div
              data-testid="account-state"
              data-account-id={account?.user?.id || ""}
              data-admin={account?.user?.isAdmin === true ? "true" : "false"}
            >
              <AccountMenu
                session={session}
                account={account}
                loading={authLoading}
                onSignIn={requireSignIn}
                onSignOut={signOut}
                onRefresh={refreshAccount}
                onBuyTrips={() => setPricingOpen(true)}
                supportEmail={PUBLIC_SUPPORT_EMAIL}
              />
            </div>
          </div>
        </div>

        {devMode && session && account && (
          <section
            data-testid="credit-balance"
            data-total={account.balance?.total}
            data-free={account.balance?.free}
            data-paid={account.balance?.paid}
            data-promotional={account.balance?.promotional}
            aria-label="DEV credit fixture"
            className="rise rounded-xl px-4 py-3 mb-3 text-xs"
            style={{ background: T.panel, border: `1px solid ${T.line}`, color: T.inkDim }}
          >
            <b style={{ color: T.ink }}>DEV account:</b> {account.user.email} · admin · {account.balance.total} credits
            ({account.balance.free} free, {account.balance.paid} paid, {account.balance.promotional} promotional)
          </section>
        )}

        {session && account && (
          <div className="rise" style={{ animationDelay: "45ms" }}>
            <AdminPromoPanel session={session} account={account} fetchImpl={fetchImpl} />
            <div data-testid="promo-redeemer">
              <PromoRedeemer
                session={session}
                siteKey={turnstileSiteKey}
                fetchImpl={fetchImpl}
                onRedeemed={(_result, initiatingSession) => refreshAccount(initiatingSession)}
              />
            </div>
          </div>
        )}

        {session && account && (devMode || pricingOpen || account?.balance?.total === 0) && (
          <div data-testid="pricing-panel" ref={pricingRef} className="rise no-print" style={{ scrollMarginTop: 16 }}>
            {account?.balance?.total === 0 && (
              <p className="text-sm mb-2" style={{ color: T.amber, fontFamily: "'Space Grotesk',sans-serif" }}>
                You used your available credit. Choose a pack to plan the next trip.
              </p>
            )}
            <PricingPanel
              onChoose={chooseTripPackage}
              busyKey={checkoutBusyKey}
              error={checkoutError}
            />
            {checkoutNotice && <p role="status" aria-live="polite" className="text-sm text-center mb-4" style={{ color: T.amber, fontFamily: "'Space Grotesk',sans-serif" }}>{checkoutNotice}</p>}
            {checkoutDelayed && (
              <button type="button" onClick={() => setCheckoutRetryKey((value) => value + 1)}
                className="w-full rounded-xl px-4 py-3 text-sm font-bold mb-3"
                style={{ minHeight: 44, background: "transparent", color: T.amber, border: `1px solid ${T.amber}`, fontFamily: "'Space Grotesk',sans-serif" }}>
                Check for credits again
              </button>
            )}
            {account?.balance?.total > 0 && !checkoutBusyKey && (
              <button type="button" onClick={() => setPricingOpen(false)}
                className="w-full rounded-xl px-4 py-3 text-sm font-bold"
                style={{ minHeight: 44, background: T.panelSoft, color: T.ink, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
                Keep planning with my current credits
              </button>
            )}
          </div>
        )}

        {/* ---------- FORM — glass command console ---------- */}
        {phase === "form" && (
          <div className="rise rounded-2xl overflow-hidden" style={{ animationDelay: "90ms", background: "rgba(28,22,48,0.55)", border: "1px solid rgba(139,108,255,0.22)", backdropFilter: "blur(18px)", WebkitBackdropFilter: "blur(18px)", boxShadow: "0 20px 60px rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.04)" }}>
            <div className="flex items-center justify-between px-5 py-2.5 text-xs" style={{ borderBottom: `1px solid rgba(139,108,255,0.15)`, color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
              <span>⚡ Claude + live web search</span>
              <span className="hidden sm:inline" style={{ letterSpacing: "0.06em" }}>X · Reddit · Michelin · RA · Eater</span>
            </div>
            <div className="space-y-6 p-5" style={{ fontFamily: "'Space Grotesk',sans-serif" }}>
            <Field label="Where are you headed">
              <input value={form.city} onChange={(e) => { set("city", e.target.value); setAutoPicked(false); }} disabled={form.surprise}
                placeholder={form.surprise ? "We'll pick the perfect city for you 🎲" : "e.g. Miami, Austin, Toronto…"}
                className="w-full rounded-lg px-4 py-3 text-lg outline-none" style={{ ...inputStyle, opacity: form.surprise ? 0.5 : 1 }} />
              <div className="mt-2">
                <Chip label="🎲 Pick a city for me — just exploring" active={form.surprise} onClick={() => set("surprise", !form.surprise)} />
              </div>
            </Field>

            <Field label="🏨 Staying at (optional)">
              <input value={form.hotel} onChange={(e) => set("hotel", e.target.value)}
                placeholder="Hotel name or neighborhood — days will anchor around it"
                className="w-full rounded-lg px-4 py-3 outline-none" style={inputStyle} />
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field label="Arriving"><input type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} className="w-full rounded-lg px-3 py-3 outline-none" style={inputStyle} /></Field>
              <Field label="Leaving"><input type="date" min={form.startDate || undefined} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} className="w-full rounded-lg px-3 py-3 outline-none" style={inputStyle} /></Field>
              <Field label="Arrival time (optional)"><input type="time" value={form.startTime} onChange={(e) => set("startTime", e.target.value)} className="w-full rounded-lg px-3 py-3 outline-none" style={inputStyle} /></Field>
              <Field label="Departure time (optional)"><input type="time" value={form.endTime} onChange={(e) => set("endTime", e.target.value)} className="w-full rounded-lg px-3 py-3 outline-none" style={inputStyle} /></Field>
            </div>

            <Field label="Who's going">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Stepper label="🕺 Guys" value={form.males} onChange={(v) => set("males", v)} />
                <Stepper label="💃 Girls" value={form.females} onChange={(v) => set("females", v)} />
                <Stepper label="🧒 Kids" value={form.kids} onChange={(v) => set("kids", v)} />
              </div>
            </Field>

            <Field label="Age range (adults — pick all that apply)">
              <div className="flex flex-wrap gap-2">
                {["18–24", "25–29", "30–35", "36–45", "45+"].map((a) => <Chip key={a} label={a} active={form.ageRanges.includes(a)} onClick={() => toggle("ageRanges", a)} />)}
              </div>
            </Field>

            <Field label="What do you want to do">
              <div className="flex flex-wrap gap-2">{VIBES.map((v) => <Chip key={v} label={v} active={form.vibes.includes(v)} onClick={() => toggle("vibes", v)} />)}</div>
            </Field>

            {form.vibes.includes("Other") && (
              <div className="rounded-xl p-4" style={{ animation: "rise .25s ease", background: T.panel, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.ink}` }}>
                <Field label="Other ✓ — tell us exactly what you're after">
                  <input value={form.otherVibe} onChange={(e) => set("otherVibe", e.target.value)}
                    placeholder="e.g. vintage record shops, ghost tours, kart racing…"
                    className="w-full rounded-lg px-4 py-3 outline-none" style={inputStyle} />
                </Field>
              </div>
            )}

            {showMusic && (
              <div className="rounded-xl p-4" style={{ animation: "rise .25s ease", background: T.panel, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.violet}` }}>
                <Field label={`${form.vibes.filter((v) => CLUB_TRIGGERS.includes(v)).join(" + ")} ✓ — what music gets you moving?`}>
                  <div className="flex flex-wrap gap-2">{MUSIC.map((m) => <Chip key={m} label={m} active={form.music.includes(m)} onClick={() => toggle("music", m)} />)}</div>
                </Field>
              </div>
            )}

            {showBarStyle && (
              <div className="rounded-xl p-4" style={{ animation: "rise .25s ease", background: T.panel, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.coral}` }}>
                <Field label="Bar hopping ✓ — what kind of bars?">
                  <div className="flex flex-wrap gap-2">{BAR_STYLES.map((b) => <Chip key={b} label={b} active={form.barStyles.includes(b)} onClick={() => toggle("barStyles", b)} />)}</div>
                </Field>
              </div>
            )}

            {showDietary && (
              <div className="rounded-xl p-4" style={{ animation: "rise .25s ease", background: T.panel, border: `1px solid ${T.line}`, borderLeft: `3px solid ${T.amber}` }}>
                <Field label="Food plans ✓ — any dietary needs in the group?">
                  <div className="flex flex-wrap gap-2">{DIETARY.map((d) => <Chip key={d} label={d} active={form.dietary.includes(d)} onClick={() => toggleDietary(d)} />)}</div>
                </Field>
              </div>
            )}

            <Field label="Budget">
              <div className="flex gap-2">{BUDGETS.map((b) => <Chip key={b} label={b} active={form.budget === b} onClick={() => set("budget", b)} />)}</div>
            </Field>

            <Field label="Getting around">
              <div className="flex flex-wrap gap-2">{GETAROUND.map((g) => <Chip key={g} label={g} active={form.getAround === g} onClick={() => set("getAround", g)} />)}</div>
            </Field>

            <Field label="Anything else (optional)">
              <input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="birthday trip, vegetarian in the group, big NBA fans…"
                className="w-full rounded-lg px-4 py-3 outline-none" style={inputStyle} />
            </Field>

            {error && <p className="text-sm" style={{ color: T.coral }}>{error}</p>}

            <TurnstileWidget
              key={generationWidgetKey}
              siteKey={turnstileSiteKey}
              onToken={setGenerationTurnstileToken}
            />
            <button disabled={!canGo || generationInFlight} onClick={build}
              className="w-full py-4 rounded-xl text-lg"
              style={{
                background: canGo && !generationInFlight ? "linear-gradient(120deg,#FF6B4A,#8B6CFF)" : T.panelSoft,
                color: canGo && !generationInFlight ? "#fff" : T.inkDim,
                fontFamily: "'Unbounded',sans-serif", fontWeight: 500,
                cursor: canGo && !generationInFlight ? "pointer" : "not-allowed",
                boxShadow: canGo && !generationInFlight ? "0 10px 30px rgba(139,108,255,0.35)" : "none",
                transition: "transform .18s cubic-bezier(.22,1,.36,1), box-shadow .18s",
              }}
              onMouseEnter={(e) => { if (canGo && !generationInFlight) e.currentTarget.style.transform = "translateY(-2px)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.transform = "none"; }}
              onMouseDown={(e) => { if (canGo && !generationInFlight) e.currentTarget.style.transform = "scale(0.98)"; }}
              onMouseUp={(e) => { if (canGo && !generationInFlight) e.currentTarget.style.transform = "translateY(-2px)"; }}>
              Build my itinerary <span aria-hidden="true">→</span>
            </button>
            <p className="text-xs text-center" style={{ color: T.inkDim }}>Live research runs on today's data — trips up to 10 days (longer ones are planned in parts).</p>
            </div>
          </div>
        )}

        {/* trip-code loader — a friend shared a plan */}
        {phase === "form" && (
          <div className="rise mt-4 rounded-xl px-4 py-3 flex items-center gap-2 flex-wrap" style={{ animationDelay: "160ms", background: "rgba(28,22,48,0.4)", border: `1px dashed ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
            <span className="text-xs" style={{ color: T.inkDim }}>🎟️ Got a trip code from a friend?</span>
            <input value={loadCode} onChange={(e) => { setLoadCode(e.target.value.toUpperCase()); setLoadErr(""); }}
              onKeyDown={(e) => e.key === "Enter" && loadTrip()}
              placeholder="e.g. KX7Q2M" maxLength={6} aria-label="Trip code"
              className="rounded-lg px-3 py-1.5 text-sm outline-none w-28 uppercase"
              style={{ background: T.night, color: T.amber, border: `1px solid ${T.line}`, letterSpacing: "0.15em", fontWeight: 700 }} />
            <button onClick={loadTrip} disabled={loadingCode || !canOpenTripCode(loadCode)}
              className="text-xs px-3 py-1.5 rounded-lg"
              style={{ background: T.panelSoft, color: T.violet, border: `1px solid ${T.line}`, fontWeight: 700, cursor: "pointer" }}>
              {loadingCode ? "Loading…" : "Open trip"}
            </button>
            {loadErr && <span className="text-xs w-full" style={{ color: T.coral }}>{loadErr}</span>}
          </div>
        )}

        {/* recent trips — personal history, survives closing the tab */}
        {phase === "form" && historyList.length > 0 && (
          <div className="rise mt-4 rounded-xl px-4 py-3" style={{ animationDelay: "220ms", background: "rgba(28,22,48,0.4)", border: `1px dashed ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
            <div className="text-xs mb-2" style={{ color: T.inkDim }}>🕘 Your recent trips</div>
            <div className="flex flex-wrap gap-2">
              {historyList.map((h) => (
                <button key={h.id} onClick={() => loadFromHistory(h.id)}
                  className="text-xs px-3 py-1.5 rounded-full"
                  style={{ background: T.panelSoft, color: T.ink, border: `1px solid ${T.line}`, cursor: "pointer", fontWeight: 700 }}>
                  {h.city} <span style={{ color: T.inkDim, fontWeight: 400 }}>· {h.s} → {h.e}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ---------- RESULTS ---------- */}
        {phase !== "form" && (
          <div data-testid="itinerary-workspace">
            <div className="flex items-center justify-between mb-6 flex-wrap gap-2">
              <div>
                <div className="text-xl" style={{ fontFamily: "'Unbounded',sans-serif", fontWeight: 800 }}>{form.city}</div>
                {tripMeta?.cityWhy && (
                  <div className="text-xs" style={{ color: T.violet, fontFamily: "'Space Grotesk',sans-serif" }}>🎲 {tripMeta.cityWhy}</div>
                )}
                <div className="text-xs" style={{ color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
                  {form.males} guys · {form.females} girls{form.kids > 0 && <> · {form.kids} kids</>} · {form.ageRanges.join(", ") || "mixed ages"} · {form.budget}
                  {form.dietary.filter((d) => d !== "No restrictions").length > 0 && (
                    <span style={{ color: T.amber }}> · {form.dietary.filter((d) => d !== "No restrictions").join(", ")}</span>
                  )}
                </div>
              </div>
              <div className="flex gap-2 no-print">
                {phase === "done" && days.length > 0 && (
                  <button onClick={() => window.print()}
                    className="text-sm px-4 py-2 rounded-lg"
                    style={{ background: T.panelSoft, color: T.ink, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
                    🖨️ Print
                  </button>
                )}
                {phase === "done" && days.length > 0 && (
                  <button onClick={() => setLive((v) => !v)} aria-pressed={live}
                    className="text-sm px-4 py-2 rounded-lg"
                    style={{ background: live ? "linear-gradient(120deg,#FF6B4A,#8B6CFF)" : T.panelSoft, color: live ? "#fff" : T.ink, border: live ? "none" : `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", fontWeight: live ? 700 : 400 }}>
                    {live ? "⦿ Live" : "▶ Live"}
                  </button>
                )}
                {phase === "done" && days.length > 0 && (
                  <button onClick={shareTrip} disabled={shareState === "working"}
                    className="text-sm px-4 py-2 rounded-lg"
                    style={{ background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: "#fff", border: "none", fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700, cursor: shareState === "working" ? "wait" : "pointer" }}>
                    {shareState === "working" ? "Preparing…" : "📤 Share"}
                  </button>
                )}
                <button onClick={returnToTripForm} disabled={manualMutationLocked} aria-disabled={manualMutationLocked} className="text-sm px-4 py-2 rounded-lg"
                  style={{ background: T.panelSoft, color: manualMutationLocked ? T.inkDim : T.ink, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", cursor: manualMutationLocked ? "not-allowed" : "pointer" }}>
                  ← Edit trip
                </button>
              </div>
            </div>

            {(shareState === "shared" || shareState === "copied" || shareState === "error") && (
              <div className="no-print rounded-xl p-4 mb-6 rise" style={{ background: T.panel, border: `1px solid rgba(139,108,255,0.35)`, fontFamily: "'Space Grotesk',sans-serif" }}>
                <div className="text-sm" style={{ color: T.ink }}>
                  {shareState === "copied" && <>✅ Itinerary copied — paste it in the group chat.</>}
                  {shareState === "shared" && <>✅ Ready to share.</>}
                  {shareState === "error" && <>⚠ Couldn't auto-copy — tap below to select the text manually.</>}
                </div>
                {shareCode ? (
                  <div className="text-sm mt-2" style={{ color: T.inkDim }}>
                    🎟️ Trip code: <span className="px-2 py-0.5 rounded font-bold" style={{ background: T.panelSoft, color: T.amber, letterSpacing: "0.15em" }}>{shareCode}</span>
                    <span> — anyone can open this app and enter it to view the full interactive plan. (Anyone with the code can see this trip.)</span>
                  </div>
                ) : (
                  <div className="text-xs mt-2" style={{ color: T.inkDim }}>Trip codes need the published app — the text version has the whole plan regardless.</div>
                )}
                <details className="mt-2">
                  <summary className="text-xs cursor-pointer" style={{ color: T.violet }}>View / copy the text version</summary>
                  <textarea readOnly value={shareText || tripToText(shareCode)} onFocus={(e) => e.target.select()}
                    className="w-full mt-2 rounded-lg p-3 text-xs" rows={8}
                    style={{ background: T.night, color: T.ink, border: `1px solid ${T.line}`, fontFamily: "monospace" }} />
                </details>
              </div>
            )}

            {error && <p className="text-sm mb-4" style={{ color: T.coral, fontFamily: "'Space Grotesk',sans-serif" }}>{error}</p>}

            {partialPreview && (
              <div className="no-print rounded-xl px-4 py-3 mb-4 flex items-center justify-between gap-3 flex-wrap"
                style={{ background: `${T.amber}12`, border: `1px solid ${T.amber}44`, fontFamily: "'Space Grotesk',sans-serif" }}>
                <span className="text-xs" style={{ color: T.amber }}>This is a partial preview and is not attached to your account.</span>
                <button onClick={resetToPlanner} className="text-xs font-bold px-3 py-1.5 rounded-lg"
                  style={{ background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: "#fff", border: "none", cursor: "pointer" }}>
                  Return to planner and retry
                </button>
              </div>
            )}

            {live && <div aria-hidden="true" style={{ height: 64 }} />}
            {live && (
              <div className="no-print" style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 50, padding: "10px 14px", background: "rgba(18,14,30,0.94)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)", borderTop: `1px solid rgba(139,108,255,0.3)`, fontFamily: "'Space Grotesk',sans-serif" }}>
                <div className="max-w-2xl mx-auto flex items-center justify-between gap-3 text-sm">
                  {liveDayIdx < 0 ? (
                    <span style={{ color: T.inkDim }}>📍 Live mode — today ({todayStr}) isn't one of this trip's days.</span>
                  ) : !liveReady ? (
                    <span style={{ color: T.inkDim }}>📍 Today's plan is still being researched…</span>
                  ) : liveNext ? (
                    <>
                      <span style={{ color: T.ink, minWidth: 0 }}>
                        <b style={{ color: T.amber }}>Up next {liveNext.time}</b> · {TYPE_ICON[liveNext.type] || "📍"} {liveNext.name}
                        {liveNext.go && <span style={{ color: T.inkDim }}> — {modeIcon(liveNext.go.m)} {liveNext.go.t}{liveNext.go.c ? ` · ${liveNext.go.c}` : ""}</span>}
                      </span>
                      <button onClick={() => openAffectedStop(liveNext.name, { dayIndex: liveDayIdx, stopIndex: liveNext.j })}
                        className="text-xs font-bold px-3 py-1.5 rounded-lg shrink-0"
                        style={{ color: "#fff", background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", border: "none", cursor: "pointer" }}>
                        Jump ↓
                      </button>
                    </>
                  ) : (
                    <span style={{ color: T.inkDim }}>🌙 That's the whole plan for today — enjoy the night.</span>
                  )}
                </div>
              </div>
            )}
            {hasRevisionAccess && (
             <div className="no-print rounded-xl px-4 py-3 mb-6 flex items-center gap-2 flex-wrap"
               style={{ background: "rgba(28,22,48,0.5)", border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
               <span className="text-xs shrink-0" style={{ color: T.inkDim }}>💬 Tweak this trip:</span>
                 <div className="w-full flex items-center justify-between gap-3 flex-wrap">
                   <span className="text-xs" style={{ color: T.amber }}>
                     {revisionsRemaining} revision{revisionsRemaining === 1 ? "" : "s"} remaining
                     {revisionDeadline ? ` · available until ${new Date(revisionDeadline).toLocaleDateString()}` : ""}
                   </span>
                   {hasRevisionAccess && (
                     <TurnstileWidget
                       key={revisionWidgetKey}
                       siteKey={turnstileSiteKey}
                       onToken={setRevisionTurnstileToken}
                     />
                   )}
                 </div>
               <input value={tweakNote} onChange={(e) => setTweakNote(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyTweak(tweakNote)}
                placeholder='"make day 2 cheaper" · "more rooftops, fewer museums"'
                aria-label="Describe a change to this trip" disabled={!canRequestRevision || tweaking}
                className="flex-1 rounded-lg px-3 py-1.5 text-sm outline-none"
                style={{ minWidth: 180, background: T.night, color: T.ink, border: `1px solid ${T.line}` }} />
              <button onClick={() => applyTweak(tweakNote)} disabled={!canRequestRevision || tweaking || !tweakNote.trim()}
                className="text-xs font-bold px-3 py-1.5 rounded-lg"
                style={{ background: tweaking || !tweakNote.trim() ? T.panelSoft : "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: tweaking || !tweakNote.trim() ? T.inkDim : "#fff", border: "none", cursor: tweaking ? "wait" : "pointer" }}>
                {tweaking ? "Re-planning…" : "Apply"}
              </button>
              <div className="w-full flex flex-wrap gap-1.5 mt-1">
                {[
                  ["💸 Cheaper", "Make the whole trip cheaper — swap pricey stops for beloved cheap-eats and free or low-cost activities locals love, keep the fun."],
                  ["🚶 More walkable", "Minimize transit — re-cluster the days so nearly everything is walkable between stops."],
                  form.kids > 0
                    ? ["🧒 Kid-friendlier", "Make every day easier with kids — daytime activities kids love, relaxed kid-welcoming dinner spots, nothing late."]
                    : ["🌙 More nightlife", "Turn the evenings up — better bars, later nights, the most buzzing spots right now."],
                ].map(([label, preset]) => (
                  <button key={label} onClick={() => applyTweak(preset)} disabled={!canRequestRevision || tweaking}
                    className="text-xs px-2.5 py-1 rounded-full"
                    style={{ background: T.panelSoft, color: tweaking ? T.inkDim : T.violet, border: `1px solid ${T.line}`, cursor: tweaking ? "wait" : "pointer", fontWeight: 700 }}>
                    {label}
                  </button>
                ))}
              </div>
            </div>
            )}

            <TripAlertBanner
              alert={tripAlert}
              onDismiss={() => {
                if (tripAlert) {
                  try {
                    localStorage.setItem(
                      alertDismissalKey(activeCode, tripAlert.at),
                      "1",
                    );
                  } catch {
                    // Dismiss for this session even if browser storage is unavailable.
                  }
                }
                setTripAlert(null);
              }}
              onViewStop={openAffectedStop}
              onRefreshDay={canRequestRevision ? (name, context = {}) => {
                const location = findAffectedStop(days, { ...context, name });
                if (location) refreshDay(location.dayIndex);
              } : undefined}
            />

            <TravelEssentials form={form} meta={tripMeta} days={days} />

            {canVote && (
              <div className="no-print flex items-center justify-between text-xs rounded-lg py-2 px-3 mb-6"
                style={{ background: "rgba(139,108,255,0.10)", border: `1px solid rgba(139,108,255,0.3)`, color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
                <span>🗳️ Group voting is on — everyone with code <b style={{ color: T.amber }}>{activeCode}</b> can 👍 stops</span>
                <button onClick={() => { refreshVotes(); refreshClaims(); }} className="font-bold px-2 py-1 rounded" style={{ color: T.violet, background: "transparent", border: "none", cursor: "pointer" }}>↻ Refresh votes</button>
              </div>
            )}

            {days.some((d) => d.enriched === false) && (
              <div className="text-xs text-center mb-6 rounded-lg py-2 px-3"
                style={{ background: T.panel, border: `1px dashed ${T.line}`, color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
                <span style={{ animation: "pulseDot 1.2s infinite", color: T.violet }}>●</span> Deep-researching all days in parallel — details, alternatives & transit are filling in…
              </div>
            )}

            {days.map((day, i) => (
              <div key={i} className="mb-8 rise print-day" style={{ animationDelay: `${Math.min(i, 6) * 90}ms` }}>
                <div className="flex items-end justify-between mb-4 flex-wrap gap-2">
                  <div>
                    <div className="text-xs uppercase" style={{ color: T.coral, letterSpacing: "0.2em", fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700 }}>
                      Day {i + 1} · {day.date}
                      {day.wx && <span style={{ color: T.inkDim, letterSpacing: "normal", textTransform: "none", fontWeight: 400 }}>  ·  {day.wx.s} {day.wx.t}</span>}
                    </div>
                    <div className="text-2xl balance" style={{ fontFamily: "'Unbounded',sans-serif", fontWeight: 500 }}>{day.theme}</div>
                    {day.enriched === true && <DayBalance stops={day.stops} />}
                    {day.live === false && (
                      <div className="text-xs mt-1" style={{ color: T.amber, fontFamily: "'Space Grotesk',sans-serif" }}>
                        {hasRevisionAccess
                          ? "⚠ Live search was unavailable — built from general knowledge. Hit ↻ to retry with live data."
                          : "⚠ Live search was unavailable — this preview was built from general knowledge."}
                      </div>
                    )}
                    {day.enriched === "failed" && (
                      <div className="text-xs mt-1" style={{ color: T.coral, fontFamily: "'Space Grotesk',sans-serif" }}>
                        {hasRevisionAccess
                          ? "⚠ Detail research failed for this day — hit ↻ to rebuild it."
                          : "⚠ Detail research is unavailable for this day in this preview."}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2 no-print">
                  {hasRevisionAccess && day.edited && day.enriched === true && (
                    <button onClick={() => fixDay(i)} disabled={!canRequestRevision || fixing !== -1}
                      className="text-xs px-3 py-2 rounded-lg"
                      style={{ background: "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: "#fff", border: "none", fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700, cursor: fixing === i ? "wait" : "pointer" }}>
                      {fixing === i ? "Re-timing…" : "✨ Fix times & transit"}
                    </button>
                  )}
                  <div className="flex gap-2 no-print">
                    <button onClick={() => dayToPNG(form, day, i)} title="Save this day as an image for the group chat"
                      className="text-xs px-3 py-2 rounded-lg"
                      style={{ background: T.panelSoft, color: T.amber, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700 }}>
                      🖼️
                    </button>
                    {hasRevisionAccess && (
                      <button onClick={() => refreshDay(i)} disabled={!canRequestRevision || refreshing !== -1}
                        className="text-xs px-3 py-2 rounded-lg"
                        style={{ background: T.panelSoft, color: refreshing === i ? T.inkDim : T.violet, border: `1px solid ${T.line}`, fontFamily: "'Space Grotesk',sans-serif", fontWeight: 700 }}>
                        {refreshing === i ? "Re-checking today's buzz…" : "↻ Refresh with today's picks"}
                      </button>
                    )}
                  </div>
                  </div>
                </div>
                {hasRevisionAccess && day.enriched === true && day.wx && RAIN_RE.test(day.wx.s || "") && (
                  <div className="no-print flex items-center justify-between gap-2 flex-wrap rounded-xl px-4 py-2.5 mb-4"
                    style={{ background: `${T.amber}12`, border: `1px solid ${T.amber}44`, fontFamily: "'Space Grotesk',sans-serif" }}>
                    <span className="text-xs" style={{ color: T.amber }}>🌧 Rain likely this day — want a plan that stays dry?</span>
                    <button onClick={() => rainproofDay(i)} disabled={!canRequestRevision || tweaking}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg"
                      style={{ background: tweaking ? T.panelSoft : "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: tweaking ? T.inkDim : "#fff", border: "none", cursor: tweaking ? "wait" : "pointer" }}>
                      {tweaking ? "Re-planning…" : "☂️ Make it indoor-friendly"}
                    </button>
                  </div>
                )}
                {hasRevisionAccess && canVote && day.enriched === true && day.stops.some((st) => (votes[venueKey(st.name)] || 0) >= 2) && day.stops.some((st) => (votes[venueKey(st.name)] || 0) < 2) && (
                  <div className="no-print flex items-center justify-between gap-2 flex-wrap rounded-xl px-4 py-2.5 mb-4"
                    style={{ background: `${T.violet}12`, border: `1px solid ${T.violet}44`, fontFamily: "'Space Grotesk',sans-serif" }}>
                    <span className="text-xs" style={{ color: "#C9BCFF" }}>📊 The group has favorites this day — rebuild around them?</span>
                    <button onClick={() => voteRebuildDay(i)} disabled={!canRequestRevision || tweaking}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg"
                      style={{ background: tweaking ? T.panelSoft : "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: tweaking ? T.inkDim : "#fff", border: "none", cursor: tweaking ? "wait" : "pointer" }}>
                      {tweaking ? "Re-planning…" : "📊 Keep the 👍s, replace the rest"}
                    </button>
                  </div>
                )}
                {refreshing === i ? (
                  <div className="text-sm py-6 text-center" style={{ color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
                    <span style={{ animation: "pulseDot 1.2s infinite" }}>●</span> Searching for what changed since your last plan…
                  </div>
                ) : (
                  <>
                    {day.prev && (
                      <div data-testid="compare-bar" className="no-print flex items-center justify-between gap-2 flex-wrap rounded-xl px-4 py-3 mb-4"
                        style={{ background: "rgba(255,194,75,0.08)", border: "1px solid rgba(255,194,75,0.4)", fontFamily: "'Space Grotesk',sans-serif" }}>
                        <span className="text-xs" style={{ color: T.amber }}>
                          🧭 Showing the {day.fromRefresh ? "fresh re-roll" : "previous version"} — the other is saved
                        </span>
                        <div className="flex gap-2">
                          <button onClick={() => compareSwap(i)} disabled={manualMutationLocked} aria-disabled={manualMutationLocked} className="text-xs font-bold px-3 py-1.5 rounded-lg"
                            style={{ background: T.panelSoft, color: manualMutationLocked ? T.inkDim : T.violet, border: `1px solid ${T.line}`, cursor: manualMutationLocked ? "not-allowed" : "pointer" }}>
                            ↔ View other version
                          </button>
                          <button onClick={() => keepVersion(i)} disabled={manualMutationLocked} aria-disabled={manualMutationLocked} className="text-xs font-bold px-3 py-1.5 rounded-lg"
                            style={{ background: manualMutationLocked ? T.panelSoft : "linear-gradient(120deg,#FF6B4A,#8B6CFF)", color: manualMutationLocked ? T.inkDim : "#fff", border: "none", cursor: manualMutationLocked ? "not-allowed" : "pointer" }}>
                            ✓ Keep this one
                          </button>
                        </div>
                      </div>
                    )}
                    {day.stops.map((s, j) => (
                      <Stop key={stopIdentity(s, day.stops, j)} stop={s} dayIndex={i} stopIndex={j}
                        expanded={openStopByDay[i] === j}
                        onToggle={() => toggleStop(i, j)}
                        summaryRef={(element) => registerStopSummary(i, j, element)}
                        last={j === day.stops.length - 1} city={form.city} date={day.date}
                        covers={Number(form.males) + Number(form.females) + Number(form.kids)}
                        isoDate={form.startDate ? new Date(new Date(form.startDate + "T12:00:00").getTime() + i * 86400000).toISOString().slice(0, 10) : ""}
                        onUndo={s.prevSelf ? () => undoStop(i, j) : null}
                        claim={claims[venueKey(s.name)] || ""}
                        onClaim={canVote ? () => claimStop(venueKey(s.name), s.name) : null}
                        spent={actuals[venueKey(s.name)] ?? null}
                        onLog={live ? () => logSpend(venueKey(s.name), s.name) : null}
                        voteCount={votes[venueKey(s.name)] || 0}
                        voted={!!myVotes[venueKey(s.name)]}
                        onVote={canVote ? () => voteStop(venueKey(s.name)) : null}
                        onSwap={day.enriched === true ? (k) => swapAlt(i, j, k) : null}
                        onMoveUp={day.enriched === true && j > 0 ? () => moveStop(i, j, -1) : null}
                        onMoveDown={day.enriched === true && j < day.stops.length - 1 ? () => moveStop(i, j, 1) : null}
                        onResearch={canRequestRevision && day.enriched === true && s.buzz === "Your pick" && researchingStop === null ? () => researchStop(i, j) : (researchingStop === `${i}-${j}` ? () => {} : null)}
                        researching={researchingStop === `${i}-${j}`}
                        manualMutationLocked={manualMutationLocked}
                        isNow={live && liveDayIdx === i && liveStopIdx === j}
                        devAlertTarget={activeCode === "DEV" && tripAlert?.changed?.[0]?.dayIndex === i && tripAlert?.changed?.[0]?.stopIndex === j}
                        anchorId={stopDomId(s, day.stops, j, day, days, i)} />
                    ))}
                    <DayFooter stops={day.stops} city={form.city} budget={form.budget} origin={form.hotel} actuals={actuals} />
                    {Array.isArray(day.phr) && day.phr.length > 0 && (
                      <div data-testid="phrasebook" className="rounded-xl px-4 py-3 mb-2 text-xs" style={{ background: T.panel, border: `1px dashed ${T.line}`, fontFamily: "'Space Grotesk',sans-serif" }}>
                        <span style={{ color: T.coral, fontWeight: 700 }}>🗣️ Say it like a local: </span>
                        {day.phr.map((p, k) => (
                          <span key={k} style={{ color: T.inkDim }}>
                            <b style={{ color: T.ink }}>{p.p}</b> — {p.m}{k < day.phr.length - 1 ? "  ·  " : ""}
                          </span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            ))}

            {phase === "loading" && (
              <div className="rounded-xl p-6 text-center" style={{ background: T.panel, border: `1px dashed ${T.line}` }}>
                <div className="text-2xl mb-2" style={{ animation: "pulseDot 1.2s infinite" }}>🔎</div>
                <div className="text-sm" style={{ color: T.ink, fontFamily: "'Space Grotesk',sans-serif" }}>{progress}</div>
                <div className="text-xs mt-1" style={{ color: T.inkDim }}>Live web research takes ~20–40s per day</div>
              </div>
            )}

            {phase === "done" && hasRevisionAccess && (
              <p className="no-print text-xs text-center mt-2" style={{ color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
                Come back any day and hit ↻ on a day — every refresh re-searches the web for that date. Transit costs & far-out weather are estimates; double-check hours & reservations before you go.
              </p>
            )}
          </div>
        )}
        <footer className="no-print mt-10 pt-6 flex flex-wrap justify-center gap-x-4 gap-y-2 text-xs"
          style={{ borderTop: `1px solid ${T.line}`, color: T.inkDim, fontFamily: "'Space Grotesk',sans-serif" }}>
          <a href="/privacy.html" style={{ color: "inherit" }}>Privacy</a>
          <a href="/terms.html" style={{ color: "inherit" }}>Terms</a>
          <a href="/refunds.html" style={{ color: "inherit" }}>Refunds</a>
          <a href="/acceptable-use.html" style={{ color: "inherit" }}>Acceptable use</a>
          {PUBLIC_SUPPORT_EMAIL && <a href={formatMailtoHref(PUBLIC_SUPPORT_EMAIL)} style={{ color: "inherit" }}>Support</a>}
        </footer>
      </div>
      <DevDiagnostics active={devMode && activeCode === "DEV"} />
    </div>
  );
}
