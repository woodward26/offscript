import { useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";

function expirationLabel(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(date);
}

function quantity(value, unit) {
  return `${value} ${unit}${value === 1 ? "" : "s"}`;
}

export function formatTimeRemaining(value, now = Date.now()) {
  const expiresAt = new Date(value).getTime();
  if (!Number.isFinite(expiresAt)) return "unavailable";
  const remaining = expiresAt - now;
  if (remaining <= 0) return "now";
  if (remaining < 60_000) return "less than a minute";

  const totalMinutes = Math.ceil(remaining / 60_000);
  const days = Math.floor(totalMinutes / 1_440);
  const hours = Math.floor((totalMinutes % 1_440) / 60);
  const minutes = totalMinutes % 60;
  if (days) return [quantity(days, "day"), hours ? quantity(hours, "hour") : ""].filter(Boolean).join(", ");
  if (hours) return [quantity(hours, "hour"), minutes ? quantity(minutes, "minute") : ""].filter(Boolean).join(", ");
  return quantity(minutes, "minute");
}

export function AdminPromoPanel({ session, account, fetchImpl = globalThis.fetch }) {
  const [promotion, setPromotion] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const operationRef = useRef(0);
  const busyRef = useRef(false);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const isAdmin = account?.user?.isAdmin === true;
  const loadState = promotion ? "success" : (busy ? "loading" : (error ? "error" : "idle"));

  useEffect(() => {
    const operationId = ++operationRef.current;
    busyRef.current = false;
    setPromotion(null);
    setError("");
    setStatus("");
    if (!isAdmin || !session?.access_token) return undefined;
    const initiatingSession = session;
    setBusy(true);
    authenticatedFetch(fetchImpl, initiatingSession, "/api/admin/promotions/current")
      .then((result) => {
        if (operationRef.current !== operationId
          || sessionRef.current?.access_token !== initiatingSession.access_token) return;
        setPromotion(result);
        setStatus("Promotion controls loaded.");
      })
      .catch((loadError) => {
        if (operationRef.current === operationId) setError(loadError?.message || "Promotion controls could not load.");
      })
      .finally(() => {
        if (operationRef.current === operationId) setBusy(false);
      });
    return () => { operationRef.current += 1; };
  }, [isAdmin, session?.access_token, session?.user?.id, fetchImpl]);

  useEffect(() => {
    const expiresAt = new Date(promotion?.codeExpiresAt).getTime();
    if (!Number.isFinite(expiresAt)) return undefined;
    let timerId;
    function updateAtMinuteBoundary() {
      const current = Date.now();
      setClock(current);
      if (current >= expiresAt) return;
      const untilNextMinute = 60_000 - (current % 60_000);
      timerId = setTimeout(updateAtMinuteBoundary, untilNextMinute);
    }
    updateAtMinuteBoundary();
    return () => clearTimeout(timerId);
  }, [promotion?.codeExpiresAt]);

  if (!isAdmin || !session?.access_token) return null;

  async function mutate(path, body, successMessage) {
    if (busyRef.current) return;
    busyRef.current = true;
    const operationId = ++operationRef.current;
    const initiatingSession = session;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const result = await authenticatedFetch(fetchImpl, initiatingSession, path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (operationRef.current !== operationId
        || sessionRef.current?.access_token !== initiatingSession.access_token) return;
      setPromotion(result);
      setStatus(successMessage);
    } catch (mutationError) {
      if (operationRef.current === operationId) setError(mutationError?.message || "The promotion could not be updated.");
    } finally {
      if (operationRef.current === operationId) {
        busyRef.current = false;
        setBusy(false);
      }
    }
  }

  async function copyCode() {
    if (!promotion?.code) return;
    try {
      await navigator.clipboard.writeText(promotion.code);
      setStatus("Current code copied.");
      setError("");
    } catch {
      setError("Copy failed. Select the code and copy it manually.");
    }
  }

  function rotate() {
    if (!window.confirm("Rotate this week's code now? The current code will stop working immediately.")) return;
    void mutate("/api/admin/promotions/rotate", {}, "The weekly code was rotated and audited.");
  }

  return (
    <section
      className="offscript-admin-promo no-print"
      aria-labelledby="offscript-admin-promo-title"
      aria-busy={busy}
      data-testid="admin-promo-state"
      data-load-state={loadState}
      data-code={promotion?.code}
      data-used={promotion?.usedCount}
      data-limit={promotion?.limit}
    >
      <style>{adminCss}</style>
      <div className="offscript-admin-heading">
        <div><span>ADMIN · WEEKLY ACCESS</span><h2 id="offscript-admin-promo-title">Friends &amp; family control</h2></div>
        {promotion && <b className={promotion.active ? "is-live" : "is-paused"}>{promotion.active ? "Code live" : "Code paused"}</b>}
      </div>
      {promotion && (
        <>
          <div className="offscript-admin-code">
            <code>{promotion.code}</code>
            <button type="button" onClick={copyCode} disabled={busy} aria-label="Copy current code">Copy</button>
          </div>
          <div className="offscript-admin-stats">
            <strong>{promotion.usedCount} / {promotion.limit} accounts</strong>
            <span>Week of {promotion.weekKey}</span>
            <time
              dateTime={promotion.codeExpiresAt}
              title={`Exact reset: ${expirationLabel(promotion.codeExpiresAt)}`}
              aria-label={`Code resets in ${formatTimeRemaining(promotion.codeExpiresAt, clock)}. Exact reset: ${expirationLabel(promotion.codeExpiresAt)}.`}
            >
              Resets in {formatTimeRemaining(promotion.codeExpiresAt, clock)}
            </time>
            <span>Exact reset {expirationLabel(promotion.codeExpiresAt)}</span>
          </div>
          <div className="offscript-admin-actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => void mutate(
                "/api/admin/promotions/disable",
                { active: !promotion.active },
                promotion.active ? "The weekly code was paused and audited." : "The weekly code was enabled and audited.",
              )}
              aria-label={promotion.active ? "Disable this week's code" : "Enable this week's code"}
            >
              {promotion.active ? "Pause code" : "Enable code"}
            </button>
            <button type="button" className="is-danger" disabled={busy} onClick={rotate} aria-label="Emergency rotate code">
              Emergency rotate
            </button>
          </div>
        </>
      )}
      <p role="status" aria-live="polite" className="offscript-admin-status">{busy ? "Updating promotion controls…" : status}</p>
      {error && <p role="alert" aria-live="assertive" className="offscript-admin-error">{error}</p>}
    </section>
  );
}

const adminCss = `
  .offscript-admin-promo{box-sizing:border-box;margin:0 0 1.25rem;padding:1rem;border:1px solid rgba(139,108,255,.4);border-radius:1.15rem;background:#211A38;color:#F2EDFF;font-family:'Space Grotesk',sans-serif;box-shadow:0 18px 50px rgba(0,0,0,.24)}
  .offscript-admin-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem}.offscript-admin-heading span{color:#B5A4FF;font-size:.66rem;font-weight:700;letter-spacing:.14em}.offscript-admin-heading h2{margin:.2rem 0 0;font:700 1.05rem 'Space Grotesk',sans-serif}.offscript-admin-heading b{padding:.35rem .55rem;border-radius:999px;font-size:.7rem;white-space:nowrap}.offscript-admin-heading .is-live{background:rgba(91,201,142,.15);color:#A8F0C8}.offscript-admin-heading .is-paused{background:rgba(255,184,76,.14);color:#FFD28A}
  .offscript-admin-code{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem;margin-top:.9rem}.offscript-admin-code code{display:flex;align-items:center;min-width:0;overflow:auto;border:1px solid #514674;border-radius:.75rem;padding:.7rem .8rem;background:#171225;color:#FFD28A;font-size:1rem;font-weight:700;letter-spacing:.08em}.offscript-admin-code button,.offscript-admin-actions button{min-height:44px;border-radius:.75rem;font:700 .8rem 'Space Grotesk',sans-serif;cursor:pointer}.offscript-admin-code button{border:0;padding:.65rem 1rem;background:#8B6CFF;color:#fff}
  .offscript-admin-stats{display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin:.75rem 0;color:#C8BFE5;font-size:.76rem}.offscript-admin-stats strong{color:#F2EDFF}.offscript-admin-actions{display:grid;grid-template-columns:1fr 1fr;gap:.55rem}.offscript-admin-actions button{border:1px solid #514674;background:#2A2145;color:#F2EDFF}.offscript-admin-actions .is-danger{border-color:rgba(255,107,74,.5);color:#FFB09D}.offscript-admin-code button:disabled,.offscript-admin-actions button:disabled{opacity:.6;cursor:wait}.offscript-admin-code button:focus-visible,.offscript-admin-actions button:focus-visible{outline:3px solid #B5A4FF;outline-offset:2px}
  .offscript-admin-status,.offscript-admin-error{min-height:1.1rem;margin:.65rem 0 0;font-size:.76rem}.offscript-admin-status{color:#A8F0C8}.offscript-admin-error{color:#FFB09D}
  @media(max-width:520px){.offscript-admin-heading{align-items:flex-start}.offscript-admin-code,.offscript-admin-actions{grid-template-columns:1fr}.offscript-admin-code button,.offscript-admin-actions button{width:100%}.offscript-admin-stats{display:grid}}
  @media(prefers-reduced-motion:reduce){.offscript-admin-promo button{transition:none}}
`;
