import { useEffect, useRef, useState } from "react";

const SCRIPT_ID = "offscript-turnstile-script";
const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let scriptPromise;

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(SCRIPT_ID);
    const script = existing || document.createElement("script");
    const loaded = () => window.turnstile
      ? resolve(window.turnstile)
      : reject(new Error("Turnstile did not initialize"));
    const failed = () => reject(new Error("Turnstile script failed to load"));

    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", failed, { once: true });
    if (!existing) {
      script.id = SCRIPT_ID;
      script.src = SCRIPT_URL;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }
  }).catch((error) => {
    document.getElementById(SCRIPT_ID)?.remove();
    scriptPromise = undefined;
    throw error;
  });

  return scriptPromise;
}

export function TurnstileWidget({ siteKey, onToken }) {
  const containerRef = useRef(null);
  const onTokenRef = useRef(onToken);
  const [status, setStatus] = useState("");

  useEffect(() => {
    onTokenRef.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let active = true;
    let widgetId;

    if (!siteKey) {
      onTokenRef.current("");
      setStatus("Human verification is unavailable. Please try again later.");
      return undefined;
    }

    setStatus("");
    loadTurnstile().then((turnstile) => {
      if (!active || !containerRef.current) return;
      widgetId = turnstile.render(containerRef.current, {
        sitekey: siteKey,
        callback: (token) => {
          if (!active) return;
          setStatus("");
          onTokenRef.current(token);
        },
        "expired-callback": () => {
          if (!active) return;
          onTokenRef.current("");
          setStatus("The human check expired. Please complete it again.");
        },
        "error-callback": () => {
          if (!active) return;
          onTokenRef.current("");
          setStatus("The human check could not load. Please try again.");
        },
      });
    }).catch(() => {
      if (!active) return;
      onTokenRef.current("");
      setStatus("The human check could not load. Please try again.");
    });

    return () => {
      active = false;
      if (widgetId !== undefined && window.turnstile?.remove) {
        window.turnstile.remove(widgetId);
      }
    };
  }, [siteKey]);

  return (
    <div>
      <div ref={containerRef} />
      {status && <p role="status" aria-live="polite" className="offscript-auth-status">{status}</p>}
    </div>
  );
}
