import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TripAlertBanner } from "./TripAlertBanner.jsx";

const alert = {
  at: 123,
  changed: [{ name: "Club Test", note: "Lineup moved" }],
};

afterEach(cleanup);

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
    const viewButton = screen.getByRole("button", { name: "View affected stop" });
    expect(viewButton).toHaveAttribute("data-dev-action", "view-affected-stop");
    fireEvent.click(viewButton);
    fireEvent.click(
      screen.getByRole("button", { name: "Refresh affected day" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss trip alert" }),
    );

    expect(onViewStop).toHaveBeenCalledWith("Club Test", alert.changed[0], { suppressScroll: false });
    expect(onRefreshDay).toHaveBeenCalledWith("Club Test", alert.changed[0]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("passes the alert context so duplicate stop names can resolve deterministically", () => {
    const onViewStop = vi.fn();
    const contextualAlert = {
      at: 123,
      changed: [{ name: "Market", note: "Hours moved", dayIndex: 2, stopIndex: 1 }],
    };

    render(<TripAlertBanner alert={contextualAlert} onViewStop={onViewStop} />);
    fireEvent.click(screen.getByRole("button", { name: "View affected stop" }));

    expect(onViewStop).toHaveBeenCalledWith("Market", contextualAlert.changed[0], { suppressScroll: false });
  });

  it("passes diagnostic scroll suppression only when the action is explicitly marked", () => {
    const onViewStop = vi.fn();
    render(<TripAlertBanner alert={alert} onViewStop={onViewStop} />);
    const action = screen.getByRole("button", { name: "View affected stop" });
    action.dataset.devSuppressScroll = "true";

    fireEvent.click(action);

    expect(onViewStop).toHaveBeenCalledWith("Club Test", alert.changed[0], { suppressScroll: true });
  });

  it("does not render without actionable changes", () => {
    const { container } = render(
      <TripAlertBanner alert={{ at: 123, changed: [] }} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps viewing available but hides refresh for an unassociated preview", () => {
    render(<TripAlertBanner alert={alert} onViewStop={vi.fn()} onDismiss={vi.fn()} />);
    expect(screen.getByRole("button", { name: "View affected stop" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Refresh affected day" })).not.toBeInTheDocument();
  });
});
