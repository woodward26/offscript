import { useEffect, useMemo, useRef, useState } from "react";
import { runDevAssertions } from "./devAssertions.js";

const buttonStyle = {
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: 8,
  background: "rgba(18,14,30,0.58)",
  color: "#F2EDFF",
  cursor: "pointer",
  fontSize: 11,
  fontWeight: 700,
  padding: "7px 10px",
};

export function DevDiagnostics({ active, runAssertions = runDevAssertions }) {
  const [run, setRun] = useState(0);
  const [results, setResults] = useState([]);
  const [copyState, setCopyState] = useState("idle");
  const copyTimerRef = useRef(null);
  const copyOperationRef = useRef(0);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      copyOperationRef.current += 1;
      if (copyTimerRef.current != null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!active) {
      setResults([]);
      return undefined;
    }

    const schedule = globalThis.requestAnimationFrame
      ? (callback) => ({ kind: "frame", id: requestAnimationFrame(callback) })
      : (callback) => ({ kind: "timeout", id: setTimeout(callback, 0) });
    const cancel = (pending) => {
      if (!pending) return;
      if (pending.kind === "frame") cancelAnimationFrame(pending.id);
      else clearTimeout(pending.id);
    };
    let checking = false;
    let dirty = false;
    let disposed = false;
    let observer = null;
    const appContent = document.querySelector('[data-testid="app-content"]');
    const workspace = document.querySelector('[data-testid="itinerary-workspace"]');
    const observedRoot = appContent || workspace;
    let pending = null;
    const scheduleCheck = () => {
      if (disposed) return;
      if (checking) {
        dirty = true;
        return;
      }
      cancel(pending);
      pending = schedule(check);
    };
    const check = async () => {
      pending = null;
      if (checking || disposed) {
        dirty = true;
        return;
      }
      checking = true;
      dirty = false;
      try {
        const nextResults = await runAssertions(document);
        if (!disposed) setResults(nextResults);
      } finally {
        checking = false;
        if (!disposed && dirty) scheduleCheck();
      }
    };
    pending = schedule(check);

    // Account and itinerary fixtures mount in adjacent React effects. Observe
    // app content (not this sibling panel) so late fixtures cannot leave stale red.
    observer = observedRoot && globalThis.MutationObserver
      ? new MutationObserver((mutations) => {
          const isDiagnosticMutation = (mutation) => (
            mutation.target.closest?.('[data-testid="dev-diagnostics"]')
            || (mutation.type === "attributes"
              && mutation.attributeName === "aria-expanded"
              && mutation.target.matches?.(".stop-card-summary"))
            || (mutation.type === "attributes"
              && mutation.attributeName === "data-dev-suppress-scroll")
            || (mutation.type === "childList"
              && mutation.target.closest?.('[data-testid="itinerary-stop"]'))
          );
          if (mutations.every(isDiagnosticMutation)) return;
          scheduleCheck();
        })
      : null;
    observer?.observe(observedRoot, { childList: true, subtree: true, attributes: true });

    return () => {
      disposed = true;
      observer?.disconnect();
      cancel(pending);
    };
  }, [active, run, runAssertions]);

  const passed = useMemo(
    () => results.length > 0 && results.every((result) => result.passed),
    [results],
  );

  if (!active) return null;

  const report = results
    .map((result) => `${result.passed ? "PASS" : "FAIL"} ${result.label}`)
    .join("\n");
  const accent = passed ? "#43D9A3" : "#FF6B4A";

  const copyReport = async () => {
    const operation = copyOperationRef.current + 1;
    copyOperationRef.current = operation;
    if (copyTimerRef.current != null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    try {
      if (typeof navigator.clipboard?.writeText !== "function") throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(report);
      if (!mountedRef.current || copyOperationRef.current !== operation) return;
      if (copyTimerRef.current != null) clearTimeout(copyTimerRef.current);
      setCopyState("copied");
      copyTimerRef.current = setTimeout(() => {
        if (copyOperationRef.current !== operation) return;
        copyTimerRef.current = null;
        if (mountedRef.current) setCopyState("idle");
      }, 1600);
    } catch {
      if (mountedRef.current && copyOperationRef.current === operation) setCopyState("failed");
    }
  };

  return (
    <aside
      className={`no-print dev-diagnostics ${passed ? "is-pass" : "is-fail"}`}
      data-testid="dev-diagnostics"
      data-status={results.length ? (passed ? "pass" : "fail") : "running"}
      aria-live="polite"
      style={{
        position: "fixed",
        zIndex: 80,
        right: 14,
        bottom: 14,
        width: "min(340px, calc(100vw - 28px))",
        padding: 15,
        border: `1px solid ${accent}66`,
        borderRadius: 14,
        background: "rgba(18,14,30,0.94)",
        boxShadow: "0 18px 55px rgba(0,0,0,0.48)",
        backdropFilter: "blur(16px)",
        color: "#F2EDFF",
        fontFamily: "'Space Grotesk', sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          aria-hidden="true"
          style={{ width: 9, height: 9, borderRadius: "50%", background: accent }}
        />
        <strong style={{ fontSize: 13 }}>
          {results.length
            ? passed
              ? "DEV checks passed"
              : "DEV checks failed"
            : "Running DEV checks"}
        </strong>
      </div>

      <ul
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "5px 10px",
          margin: "12px 0",
          padding: 0,
          listStyle: "none",
          color: "#A79DC9",
          fontSize: 10,
        }}
      >
        {results.map((result) => (
          <li key={result.id} style={{ color: result.passed ? "#B7EFD9" : "#FFB2A1" }}>
            <span aria-hidden="true">{result.passed ? "✓" : "×"}</span>{" "}
            {result.label}
          </li>
        ))}
      </ul>

      <div style={{ display: "flex", gap: 7 }}>
        <button type="button" style={buttonStyle} onClick={() => setRun((value) => value + 1)}>
          Run again
        </button>
        <button type="button" style={buttonStyle} onClick={copyReport} disabled={!results.length}>
          {copyState === "copied" ? "Copied" : copyState === "failed" ? "Copy failed" : "Copy report"}
        </button>
      </div>
    </aside>
  );
}
