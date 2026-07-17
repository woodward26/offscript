export function ExpandableStopCard({
  id,
  stopName,
  expanded,
  onToggle,
  summary,
  badges,
  children,
  summaryRef,
  accent = "default",
  devAlertTarget = false,
}) {
  const panelId = `${id}-details`;
  const titleId = `${id}-title`;

  return (
    <article
      data-testid="itinerary-stop"
      data-stop-name={stopName}
      data-accent={accent}
      data-dev-alert-target={devAlertTarget ? "true" : undefined}
      className={`stop-card-shell${expanded ? " is-expanded" : ""}`}
    >
      <button
        ref={summaryRef}
        type="button"
        className="stop-card-summary"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={onToggle}
      >
        <span id={titleId} className="stop-card-summary__main">{summary}</span>
        {badges && <span className="stop-card-summary__badges">{badges}</span>}
        <span aria-hidden="true" className="stop-card-summary__chevron">⌄</span>
      </button>
      {expanded && (
        <div
          id={panelId}
          className="stop-card-details"
          role="region"
          aria-label={`${stopName} details`}
          aria-labelledby={titleId}
        >
          {children}
        </div>
      )}
    </article>
  );
}
