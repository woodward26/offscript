import { useEffect, useId, useMemo, useRef, useState } from "react";
import { getPublicConfig } from "../../lib/publicConfig.js";
import { TurnstileWidget } from "../security/TurnstileWidget.jsx";

function publicTurnstileSiteKey() {
  try {
    return getPublicConfig().turnstileSiteKey;
  } catch {
    return "";
  }
}

function focusableElements(container) {
  return Array.from(container.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
  ));
}

export function MagicLinkDialog({ open, onClose, onSend, siteKey }) {
  const [email, setEmail] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef(null);
  const emailRef = useRef(null);
  const sentRef = useRef(null);
  const previousFocusRef = useRef(null);
  const requestRef = useRef(0);
  const titleId = useId();
  const descriptionId = useId();
  const errorId = useId();
  const resolvedSiteKey = useMemo(
    () => (open ? siteKey ?? publicTurnstileSiteKey() : ""),
    [open, siteKey],
  );

  useEffect(() => {
    if (!open) return undefined;
    previousFocusRef.current = document.activeElement;
    setEmail("");
    setCaptchaToken("");
    setPending(false);
    setSent(false);
    setError("");
    emailRef.current?.focus();

    return () => {
      requestRef.current += 1;
      const previous = previousFocusRef.current;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  useEffect(() => {
    if (sent) sentRef.current?.focus();
  }, [sent]);

  if (!open) return null;

  const canSubmit = Boolean(email.trim() && captchaToken && !pending);

  async function submit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    const requestId = ++requestRef.current;
    setPending(true);
    setError("");
    try {
      await onSend(email.trim(), captchaToken);
      if (requestId === requestRef.current) setSent(true);
    } catch (sendError) {
      if (requestId === requestRef.current) {
        setError(sendError?.message || "We couldn't send the sign-in link. Please try again.");
        setCaptchaToken("");
      }
    } finally {
      if (requestId === requestRef.current) setPending(false);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const elements = focusableElements(dialogRef.current);
    if (!elements.length) return;
    const first = elements[0];
    const last = elements[elements.length - 1];
    if (document.activeElement === sentRef.current) {
      event.preventDefault();
      first.focus();
      return;
    }
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="offscript-auth-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <style>{`
        .offscript-auth-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:1rem;background:rgba(8,5,15,.78);backdrop-filter:blur(10px)}
        .offscript-auth-dialog{position:relative;width:min(100%,28rem);max-height:calc(100vh - 2rem);overflow:auto;border:1px solid rgba(139,108,255,.45);border-radius:1.25rem;padding:1.5rem;background:#1C1630;color:#F2EDFF;box-shadow:0 24px 80px rgba(0,0,0,.55);font-family:'Space Grotesk',sans-serif}
        .offscript-auth-close{position:absolute;top:.8rem;right:.8rem;width:2.5rem;height:2.5rem;border:1px solid #4B416F;border-radius:999px;background:#241C3D;color:#F2EDFF;font-size:1.25rem;cursor:pointer}
        .offscript-auth-input{box-sizing:border-box;width:100%;border:1px solid #5B4E83;border-radius:.7rem;padding:.8rem 1rem;background:#120E1E;color:#F2EDFF;font:inherit}
        .offscript-auth-submit{width:100%;border:0;border-radius:.75rem;padding:.9rem 1rem;background:linear-gradient(120deg,#A63A24,#5D3BC2);color:white;font:700 .95rem 'Space Grotesk',sans-serif;cursor:pointer}
        .offscript-auth-submit:disabled{background:#38305A;color:#C8BFE5;cursor:not-allowed}
        .offscript-auth-dialog button:focus-visible,.offscript-auth-dialog input:focus-visible,.offscript-auth-dialog [role=status]:focus-visible{outline:3px solid #B5A4FF;outline-offset:3px}
        .offscript-auth-error{color:#FF9B84;margin:.75rem 0 0}
        .offscript-auth-status{color:#C8BFE5;font-size:.82rem;margin:.65rem 0 0}
        @media (max-width:420px){.offscript-auth-dialog{padding:1.25rem 1rem;border-radius:1rem}.offscript-auth-backdrop{padding:.6rem}}
        @media (prefers-reduced-motion:reduce){.offscript-auth-backdrop,.offscript-auth-dialog{scroll-behavior:auto}}
      `}</style>
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="offscript-auth-dialog"
        onKeyDown={handleKeyDown}
      >
        <button type="button" className="offscript-auth-close" aria-label="Close sign-in dialog" onClick={onClose}>×</button>
        {sent ? (
          <div ref={sentRef} role="status" aria-live="polite" tabIndex={-1}>
            <p style={{ color: "#FF8A70", fontWeight: 700, margin: "0 0 .5rem" }}>Link sent</p>
            <h2 id={titleId} style={{ margin: "0 2.5rem .75rem 0", fontFamily: "'Unbounded',sans-serif", fontSize: "1.45rem" }}>Check your email</h2>
            <p id={descriptionId} style={{ color: "#C8BFE5", lineHeight: 1.55, margin: 0 }}>
              We sent a one-time sign-in link to <strong style={{ color: "#F2EDFF" }}>{email.trim()}</strong>.
            </p>
          </div>
        ) : (
          <>
            <h2 id={titleId} style={{ margin: "0 2.5rem .65rem 0", fontFamily: "'Unbounded',sans-serif", fontSize: "1.45rem" }}>Sign in to OffScript</h2>
            <p id={descriptionId} style={{ color: "#C8BFE5", lineHeight: 1.55, margin: "0 0 1.2rem" }}>
              No password needed. We’ll email you a secure, one-time link.
            </p>
            <form onSubmit={submit}>
              <label htmlFor="offscript-sign-in-email" style={{ display: "block", fontWeight: 700, marginBottom: ".45rem" }}>Email address</label>
              <input
                ref={emailRef}
                id="offscript-sign-in-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => { setEmail(event.target.value); setError(""); }}
                aria-invalid={error ? "true" : "false"}
                aria-describedby={error ? errorId : descriptionId}
                className="offscript-auth-input"
              />
              {error && <p id={errorId} role="alert" aria-live="assertive" className="offscript-auth-error">{error}</p>}
              <div style={{ margin: "1rem 0" }}>
                <TurnstileWidget siteKey={resolvedSiteKey} onToken={(token) => { setCaptchaToken(token); if (token) setError(""); }} />
              </div>
              <button
                type="submit"
                disabled={!canSubmit}
                aria-label={pending ? "Sending sign-in link" : undefined}
                className="offscript-auth-submit"
              >
                {pending ? "Sending…" : "Email me a sign-in link"}
              </button>
            </form>
          </>
        )}
      </section>
    </div>
  );
}
