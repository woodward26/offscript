import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TripAlertBanner } from "./TripAlertBanner.jsx";

const alert = {
  at: 123,
  changed: [{ name: "Club Test", note: "Lineup moved" }],
};

describe("TripAlertBanner", () => {
  it("shows a change and exposes recovery actions", () => {
    const onViewStop = vi.fn();
    const onRefreshDay = vi.fn();
    const onDismiss = vi.fn();

    render(
      <TripAlertBanner
        alert={alert}
        onViewStop={onViewStop}
        onRefreshDay={onRefreshDay}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByTestId("trip-alert-banner")).toHaveTextContent(
      "Club Test",
    );
    fireEvent.click(screen.getByRole("button", { name: "View affected stop" }));
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh affected day" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss trip alert" }),
    );

    expect(onViewStop).toHaveBeenCalledWith("Club Test");
    expect(onRefreshDay).toHaveBeenCalledWith("Club Test");
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("does not render without actionable changes", () => {
    const { container } = render(
      <TripAlertBanner alert={{ at: 123, changed: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
