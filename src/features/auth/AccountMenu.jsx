import { useEffect, useId, useRef, useState } from "react";
import { formatMailtoHref } from "../../config/publicIdentity.js";

function promotionalExpiration(account) {
  return account?.balance?.promotionalExpiresAt || null;
}

function formatExpiration(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

export function AccountMenu({
  session,
  account,
  loading = false,
  onSignIn,
  onSignOut,
  onRefresh,
  onBuyTrips,
  supportEmail,
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();
  const credits = account?.balance?.total ?? 0;
  const promotionCount = account?.balance?.promotional ?? 0;
  const expiration = formatExpiration(promotionalExpiration(account));
  const email = account?.user?.email || session?.user?.email || "Signed-in traveler";
  const supportHref = formatMailtoHref(supportEmail);

  useEffect(() => {
    if (!open) return undefined;
    rootRef.current?.querySelector('[role="menuitem"]:not([disabled])')?.focus();
    const closeOnOutsideClick = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () => document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);

  useEffect(() => {
    if (!session) setOpen(false);
  }, [session]);

  if (loading) {
    return <button type="button" className="offscript-account-trigger" disabled aria-label="Account loading">Account…</button>;
  }

  if (!session) {
    return (
      <>
        <style>{accountMenuCss}</style>
        <button type="button" className="offscript-account-trigger" onClick={onSignIn}>Sign in</button>
      </>
    );
  }

  function showMenu() {
    setOpen(true);
    setError("");
    if (onRefresh) {
      Promise.resolve(onRefresh()).catch((refreshError) => {
        setError(refreshError?.message || "Account details could not be refreshed.");
      });
    }
  }

  function toggleMenu() {
    if (open) setOpen(false);
    else showMenu();
  }

  async function buyTrips() {
    if (!onBuyTrips || pending) return;
    setPending(true);
    setError("");
    try {
      await onBuyTrips();
      setOpen(false);
      triggerRef.current?.focus();
    } catch (buyError) {
      setError(buyError?.message || "Trips could not be opened. Please try again.");
    } finally {
      setPending(false);
    }
  }

  async function signOut() {
    if (!onSignOut || pending) return;
    setPending(true);
    setError("");
    try {
      await onSignOut();
      setOpen(false);
      triggerRef.current?.focus();
    } catch (signOutError) {
      setError(signOutError?.message || "Could not sign out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    if (!open) {
      event.preventDefault();
      showMenu();
      return;
    }
    const items = Array.from(rootRef.current?.querySelectorAll('[role="menuitem"]:not([disabled])') || []);
    if (!items.length) return;
    event.preventDefault();
    const currentIndex = items.indexOf(document.activeElement);
    const delta = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = currentIndex === -1
      ? (delta === 1 ? 0 : items.length - 1)
      : (currentIndex + delta + items.length) % items.length;
    items[nextIndex].focus();
  }

  function handleBlur(event) {
    const next = event.relatedTarget;
    if (next && !rootRef.current?.contains(next)) setOpen(false);
    if (!next) {
      queueMicrotask(() => {
        if (!rootRef.current?.contains(document.activeElement)) setOpen(false);
      });
    }
  }

  return (
    <div ref={rootRef} className="offscript-account" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <style>{accountMenuCss}</style>
      <button
        ref={triggerRef}
        type="button"
        className="offscript-account-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggleMenu}
      >
        <span aria-hidden="true">✦</span> {credits} {credits === 1 ? "credit" : "credits"}
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label="Account" className="offscript-account-panel">
          <div className="offscript-account-summary">
            <strong>{credits} {credits === 1 ? "trip credit" : "trip credits"}</strong>
            <span title={email}>{email}</span>
            {promotionCount > 0 && expiration && (
              <span className="offscript-account-promo">Promotional credits expire {expiration}</span>
            )}
          </div>
          {onBuyTrips && <button role="menuitem" type="button" disabled={pending} onClick={buyTrips}>Buy trips</button>}
          <a role="menuitem" href="/privacy.html">Privacy</a>
          <a role="menuitem" href="/terms.html">Terms</a>
          <a role="menuitem" href="/acceptable-use.html">Acceptable use</a>
          {supportHref && <a role="menuitem" href={supportHref}>Support</a>}
          <button role="menuitem" type="button" disabled={pending} onClick={signOut}>
            {pending ? "Signing out…" : "Sign out"}
          </button>
          {error && <p role="alert" aria-live="assertive" className="offscript-account-error">{error}</p>}
        </div>
      )}
    </div>
  );
}

const accountMenuCss = `
  .offscript-account{position:relative;flex:0 0 auto;font-family:'Space Grotesk',sans-serif}
  .offscript-account-trigger{min-height:44px;border:1px solid rgba(181,164,255,.62);border-radius:999px;padding:.62rem .9rem;background:rgba(28,22,48,.88);color:#F2EDFF;font:700 .84rem 'Space Grotesk',sans-serif;white-space:nowrap;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.25)}
  .offscript-account-trigger:disabled{color:#C8BFE5;cursor:wait}
  .offscript-account-panel{position:absolute;top:calc(100% + .55rem);right:0;z-index:80;display:grid;width:17rem;max-width:calc(100vw - 2rem);overflow:hidden;border:1px solid rgba(139,108,255,.45);border-radius:1rem;background:#1C1630;box-shadow:0 20px 60px rgba(0,0,0,.5)}
  .offscript-account-summary{display:grid;gap:.25rem;padding:1rem;border-bottom:1px solid #38305A;color:#F2EDFF}
  .offscript-account-summary span{overflow:hidden;color:#C8BFE5;font-size:.78rem;text-overflow:ellipsis;white-space:nowrap}
  .offscript-account-summary .offscript-account-promo{color:#FFB09D;white-space:normal}
  .offscript-account-panel a,.offscript-account-panel button[role=menuitem]{box-sizing:border-box;width:100%;border:0;border-bottom:1px solid rgba(56,48,90,.7);padding:.72rem 1rem;background:transparent;color:#F2EDFF;font:500 .88rem 'Space Grotesk',sans-serif;text-align:left;text-decoration:none;cursor:pointer}
  .offscript-account-panel a:hover,.offscript-account-panel button[role=menuitem]:hover{background:#2A2145}
  .offscript-account-panel button[role=menuitem]:disabled{color:#C8BFE5;cursor:wait}
  .offscript-account-trigger:focus-visible,.offscript-account-panel a:focus-visible,.offscript-account-panel button:focus-visible{outline:3px solid #B5A4FF;outline-offset:-3px}
  .offscript-account-error{margin:0;padding:.75rem 1rem;color:#FF9B84;font-size:.8rem;line-height:1.4}
  @media(max-width:420px){.offscript-account-trigger{min-height:44px;padding:.55rem .72rem;font-size:.78rem}.offscript-account-panel{position:fixed;top:4.5rem;right:1rem;left:1rem;width:auto;max-width:none;max-height:calc(100vh - 5.5rem);max-height:calc(100dvh - 5.5rem);overflow-y:auto}}
  @media(prefers-reduced-motion:reduce){.offscript-account-trigger,.offscript-account-panel{transition:none}}
`;
