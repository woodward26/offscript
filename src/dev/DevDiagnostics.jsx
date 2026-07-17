import { useEffect, useMemo, useState } from "react";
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

export function DevDiagnostics({ active }) {
  const [run, setRun] = useState(0);
  const [results, setResults] = useState([]);
  const [copied, setCopied] = useState(false);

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
    let disposed = false;
    let observer = null;
    const workspace = document.querySelector('[data-testid="itinerary-workspace"]');
    const observe = () => observer?.observe(workspace, { childList: true, subtree: true });
    const check = async () => {
      if (checking || disposed) return;
      checking = true;
      observer?.disconnect();
      const nextResults = await runDevAssertions(document);
      if (!disposed) setResults(nextResults);
      checking = false;
      if (!disposed) observe();
    };
    let pending = schedule(check);

    // DEV features can mount in adjacent React effects. Recheck only when the
    // itinerary workspace changes so the panel cannot retain a stale red state.
    observer = workspace && globalThis.MutationObserver
      ? new MutationObserver(() => {
          cancel(pending);
          pending = schedule(check);
        })
      : null;
    observe();

    return () => {
      disposed = true;
      observer?.disconnect();
      cancel(pending);
    };
  }, [active, run]);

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
    try {
      await navigator.clipboard?.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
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
          {copied ? "Copied" : "Copy report"}
        </button>
      </div>
    </aside>
  );
}
