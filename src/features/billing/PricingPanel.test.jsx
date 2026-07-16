import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PricingPanel } from "./PricingPanel.jsx";

afterEach(cleanup);

describe("PricingPanel", () => {
  it("shows approved prices and identifies the recommended pack", () => {
    const onChoose = vi.fn();
    render(<PricingPanel onChoose={onChoose} busyKey="" />);
    expect(screen.getByText("$4.99")).toBeInTheDocument();
    expect(screen.getByText("$11.99")).toBeInTheDocument();
    expect(screen.getByText("$29.99")).toBeInTheDocument();
    expect(screen.getByText("Best value for most trips")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Buy 3 trips for $11.99" }));
    expect(onChoose).toHaveBeenCalledWith("three");
  });

  it("explains eligible wallets without promising PayPal", () => {
    render(<PricingPanel onChoose={() => {}} busyKey="" />);
    expect(screen.getByText(/Apple Pay, Google Pay, and Link/i)).toBeInTheDocument();
    expect(screen.queryByText(/PayPal/i)).not.toBeInTheDocument();
  });

  it("discloses the seven-day revision window", () => {
    render(<PricingPanel onChoose={() => {}} busyKey="" />);
    expect(screen.getByText(/two revisions within 7 days/i)).toBeInTheDocument();
  });

  it("disables every package and announces progress while checkout opens", () => {
    render(<PricingPanel onChoose={() => {}} busyKey="three" />);
    expect(screen.getAllByRole("button")).toHaveLength(3);
    for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Opening secure checkout");
    expect(screen.getByRole("button", { name: "Opening checkout for 3 trips" })).toHaveAttribute("aria-busy", "true");
  });

  it("announces purchase errors and supplies touch-safe keyboard focus styling", () => {
    render(<PricingPanel onChoose={() => {}} busyKey="" error="Checkout could not open." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Checkout could not open.");
    const styles = document.querySelector("style").textContent;
    expect(styles).toContain("min-height:44px");
    expect(styles).toContain(":focus-visible");
  });
});
