import { useEffect, useRef, useState } from "react";
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";
import { TurnstileWidget } from "../security/TurnstileWidget.jsx";

function formatExpiration(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", year: "numeric",
  }).format(date);
}

function refreshAccountBestEffort(onRedeemed, result, initiatingSession) {
  if (!onRedeemed) return;
  try {
    Promise.resolve(onRedeemed(result, initiatingSession)).catch(() => {});
  } catch {
    // Redemption is already confirmed; an account refresh cannot undo it.
  }
}

export function PromoRedeemer({
  session,
  siteKey,
  onRedeemed,
  fetchImpl = globalThis.fetch,
}) {
  const [code, setCode] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [widgetKey, setWidgetKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const sessionRef = useRef(session);
  const inFlightRef = useRef(false);
  const operationRef = useRef(0);
  sessionRef.current = session;

  useEffect(() => {
    operationRef.current += 1;
    inFlightRef.current = false;
    setBusy(false);
    setCode("");
    setTurnstileToken("");
    setWidgetKey((value) => value + 1);
    setStatus("");
    setError("");
  }, [session?.access_token, session?.user?.id]);

  async function submit(event) {
    event.preventDefault();
    if (inFlightRef.current || !session?.access_token || !turnstileToken || !code.trim()) return;
    inFlightRef.current = true;
    const operationId = ++operationRef.current;
    const initiatingSession = session;
    const singleUseToken = turnstileToken;
    setTurnstileToken("");
    setWidgetKey((value) => value + 1);
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const result = await authenticatedFetch(fetchImpl, initiatingSession, "/api/promotions/redeem", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-turnstile-token": singleUseToken,
        },
        body: JSON.stringify({ code }),
      });
      if (operationRef.current !== operationId
        || sessionRef.current?.access_token !== initiatingSession.access_token
        || sessionRef.current?.user?.id !== initiatingSession.user?.id) return;
      const expiration = formatExpiration(result?.expiresAt);
      if (result?.tripsAdded !== 3 || !expiration) throw new Error("Credits could not be verified. Refresh your account.");
      setCode("");
      setStatus(`3 trips added · expires ${expiration}`);
      refreshAccountBestEffort(onRedeemed, result, initiatingSession);
    } catch (redeemError) {
      if (operationRef.current !== operationId
        || sessionRef.current?.access_token !== initiatingSession.access_token) return;
      setError(redeemError?.message || "The code could not be redeemed. Please try again.");
    } finally {
      if (operationRef.current === operationId) {
        inFlightRef.current = false;
        setBusy(false);
      }
    }
  }

  return (
    <section className="offscript-promo-redeemer no-print" aria-labelledby="offscript-promo-title" aria-busy={busy}>
      <style>{promoCss}</style>
      <div className="offscript-promo-copy">
        <span className="offscript-promo-kicker">FRIENDS &amp; FAMILY</span>
        <h2 id="offscript-promo-title">Have a weekly code?</h2>
        <p>Add 3 trip credits, each with two revisions. Credits expire 90 days after redemption.</p>
      </div>
      <form onSubmit={submit} className="offscript-promo-form">
        <label htmlFor="offscript-promo-code">Friends and family code</label>
        <div className="offscript-promo-entry">
          <input
            id="offscript-promo-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="OS-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck="false"
            maxLength={20}
            disabled={busy}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "offscript-promo-error" : "offscript-promo-help"}
          />
          <button type="submit" disabled={busy || !code.trim() || !turnstileToken}>
            {busy ? "Redeeming…" : "Redeem 3 trips"}
          </button>
        </div>
        <span id="offscript-promo-help" className="offscript-promo-help">Codes reset every Monday in Eastern time.</span>
        <TurnstileWidget key={widgetKey} siteKey={siteKey} onToken={setTurnstileToken} />
      </form>
      {status && <p role="status" aria-live="polite" className="offscript-promo-success">{status}</p>}
      {error && <p id="offscript-promo-error" role="alert" aria-live="assertive" className="offscript-promo-error">{error}</p>}
    </section>
  );
}

const promoCss = `
  .offscript-promo-redeemer{box-sizing:border-box;display:grid;grid-template-columns:minmax(0,.85fr) minmax(16rem,1.15fr);gap:1rem;margin:0 0 1.25rem;padding:1rem;border:1px solid rgba(255,107,74,.34);border-radius:1.15rem;background:linear-gradient(145deg,rgba(36,28,61,.92),rgba(28,22,48,.82));box-shadow:0 18px 50px rgba(0,0,0,.24);color:#F2EDFF;font-family:'Space Grotesk',sans-serif}
  .offscript-promo-copy{min-width:0}.offscript-promo-kicker{display:block;margin-bottom:.3rem;color:#FF9B84;font-size:.68rem;font-weight:700;letter-spacing:.15em}.offscript-promo-copy h2{margin:0;font:700 1.08rem 'Space Grotesk',sans-serif}.offscript-promo-copy p{margin:.45rem 0 0;color:#C8BFE5;font-size:.8rem;line-height:1.5}
  .offscript-promo-form{display:grid;align-content:start;gap:.5rem;min-width:0}.offscript-promo-form label{font-size:.75rem;font-weight:700}.offscript-promo-entry{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem}.offscript-promo-entry input,.offscript-promo-entry button{box-sizing:border-box;min-height:44px;border-radius:.75rem;font:700 .84rem 'Space Grotesk',sans-serif}.offscript-promo-entry input{min-width:0;border:1px solid #514674;padding:.65rem .75rem;background:#171225;color:#F2EDFF;letter-spacing:.06em;text-transform:uppercase}.offscript-promo-entry button{border:0;padding:.65rem .85rem;background:linear-gradient(120deg,#FF6B4A,#8B6CFF);color:#fff;cursor:pointer}.offscript-promo-entry button:disabled{filter:saturate(.45);opacity:.64;cursor:not-allowed}
  .offscript-promo-entry input:focus-visible,.offscript-promo-entry button:focus-visible{outline:3px solid #B5A4FF;outline-offset:2px}.offscript-promo-help{color:#AFA5CF;font-size:.7rem}.offscript-promo-success,.offscript-promo-error{grid-column:1/-1;margin:0;padding:.7rem .8rem;border-radius:.7rem;font-size:.82rem}.offscript-promo-success{background:rgba(91,201,142,.14);color:#A8F0C8}.offscript-promo-error{background:rgba(255,107,74,.12);color:#FFB09D}
  @media(max-width:520px){.offscript-promo-redeemer{grid-template-columns:1fr}.offscript-promo-entry{grid-template-columns:1fr}.offscript-promo-entry button{width:100%}}
  @media(prefers-reduced-motion:reduce){.offscript-promo-entry button{transition:none}}
`;
