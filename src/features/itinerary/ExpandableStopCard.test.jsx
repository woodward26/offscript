import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExpandableStopCard } from "./ExpandableStopCard.jsx";

afterEach(cleanup);

describe("ExpandableStopCard", () => {
  it("exposes an accessible controlled accordion", () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <ExpandableStopCard
        id="stop-0-0"
        stopName="Morning Museum"
        expanded={false}
        onToggle={onToggle}
        summary={<span>Morning Museum</span>}
        badges={<span>$35</span>}
      >
        <p>Full researched detail</p>
      </ExpandableStopCard>,
    );

    const button = screen.getByRole("button", { name: /Morning Museum/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveAttribute("aria-controls", "stop-0-0-details");
    expect(screen.queryByText("Full researched detail")).not.toBeInTheDocument();

    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledTimes(1);

    rerender(
      <ExpandableStopCard
        id="stop-0-0"
        stopName="Morning Museum"
        expanded
        onToggle={onToggle}
        summary={<span>Morning Museum</span>}
        badges={<span>$35</span>}
      >
        <p>Full researched detail</p>
      </ExpandableStopCard>,
    );
    expect(button).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("region", { name: "Morning Museum" })).toHaveAttribute("id", "stop-0-0-details");
    expect(screen.getByText("Full researched detail")).toBeInTheDocument();
  });

  it("keeps summary badges visible while details are collapsed", () => {
    render(
      <ExpandableStopCard
        id="stop-1-2"
        stopName="Dinner"
        expanded={false}
        onToggle={() => {}}
        summary={<span>Day 2 · 7:30 PM · Dinner</span>}
        badges={<><span>Food</span><span>~$40</span><span>Booking needed</span></>}
      >
        <a href="https://example.com">Reserve</a>
      </ExpandableStopCard>,
    );

    expect(screen.getByText(/Day 2 · 7:30 PM · Dinner/)).toBeVisible();
    expect(screen.getByText("Food")).toBeVisible();
    expect(screen.getByText("~$40")).toBeVisible();
    expect(screen.getByText("Booking needed")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Reserve" })).not.toBeInTheDocument();
    expect(screen.getByTestId("itinerary-stop")).toHaveAttribute("data-stop-name", "Dinner");
  });

  it("forwards a ref to the real summary button for alert focus", () => {
    const summaryRef = { current: null };
    render(
      <ExpandableStopCard
        id="stop-0-0"
        stopName="Cafe"
        expanded={false}
        onToggle={() => {}}
        summaryRef={summaryRef}
        summary={<span>Cafe</span>}
      >
        Details
      </ExpandableStopCard>,
    );

    expect(summaryRef.current).toBe(screen.getByRole("button", { name: /Cafe/ }));
  });

  it("exposes a deterministic DEV alert target without changing its accessible contract", () => {
    render(
      <ExpandableStopCard
        id="stop-friday-cafe"
        stopName="Cafe"
        expanded={false}
        onToggle={() => {}}
        devAlertTarget
        summary={<span>Cafe</span>}
      >
        Details
      </ExpandableStopCard>,
    );

    expect(screen.getByTestId("itinerary-stop")).toHaveAttribute("data-dev-alert-target", "true");
  });
});
