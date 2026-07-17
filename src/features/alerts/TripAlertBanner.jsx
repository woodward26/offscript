const palette = {
  amber: "#FFC24B",
  coral: "#FF6B4A",
  ink: "#F2EDFF",
  inkDim: "#A79DC9",
  night: "#120E1E",
  violet: "#8B6CFF",
};

const actionStyle = {
  border: "1px solid rgba(255,194,75,0.32)",
  borderRadius: 9,
  background: "rgba(18,14,30,0.62)",
  color: palette.ink,
  cursor: "pointer",
  fontFamily: "'Space Grotesk', sans-serif",
  fontSize: 12,
  fontWeight: 700,
  padding: "8px 11px",
};

export function TripAlertBanner({
  alert,
  onDismiss,
  onViewStop,
  onRefreshDay,
}) {
  if (!alert?.changed?.length) return null;

  const first = alert.changed[0];
  const extra = alert.changed.length - 1;

  return (
    <section
      className="no-print trip-alert rise"
      data-testid="trip-alert-banner"
      aria-labelledby="trip-alert-title"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexWrap: "wrap",
        gap: 14,
        marginBottom: 24,
        padding: "15px 16px",
        border: "1px solid rgba(255,194,75,0.38)",
        borderRadius: 14,
        background:
          "linear-gradient(120deg, rgba(255,194,75,0.13), rgba(255,107,74,0.08))",
        boxShadow: "0 12px 30px rgba(0,0,0,0.18)",
        fontFamily: "'Space Grotesk', sans-serif",
      }}
    >
      <div style={{ minWidth: 210, flex: "1 1 260px" }}>
        <div
          style={{
            color: palette.amber,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.16em",
            textTransform: "uppercase",
            marginBottom: 4,
          }}
        >
          Fresh trip intelligence
        </div>
        <strong id="trip-alert-title" style={{ color: palette.ink, fontSize: 14 }}>
          Trip update: {first.name}
        </strong>
        <p style={{ color: palette.inkDim, fontSize: 12, margin: "4px 0 0" }}>
          {first.note}
          {extra > 0
            ? ` · ${extra} more change${extra === 1 ? "" : "s"}`
            : ""}
        </p>
      </div>

      <div
        className="trip-alert__actions"
        style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 7 }}
      >
        <button
          type="button"
          data-dev-action="view-affected-stop"
          style={actionStyle}
          onClick={(event) => onViewStop?.(first.name, first, {
            suppressScroll: event.currentTarget.dataset.devSuppressScroll === "true",
          })}
        >
          View affected stop
        </button>
        {onRefreshDay && (
          <button
            type="button"
            style={{
              ...actionStyle,
              border: "none",
              background: `linear-gradient(120deg, ${palette.coral}, ${palette.violet})`,
              color: "#fff",
            }}
            onClick={() => onRefreshDay(first.name, first)}
          >
            Refresh affected day
          </button>
        )}
        <button
          type="button"
          aria-label="Dismiss trip alert"
          style={{
            ...actionStyle,
            width: 34,
            padding: "8px 0",
            color: palette.inkDim,
          }}
          onClick={onDismiss}
        >
          ×
        </button>
      </div>
    </section>
  );
}
