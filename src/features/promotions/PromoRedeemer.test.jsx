import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../security/TurnstileWidget.jsx", () => ({
  TurnstileWidget: ({ onToken }) => (
    <button type="button" onClick={() => onToken("fresh-human-token")}>Complete human check</button>
  ),
}));

import { PromoRedeemer } from "./PromoRedeemer.jsx";

afterEach(cleanup);

const session = { access_token: "account-token", user: { id: "user-1" } };

function ok(body) {
  return Promise.resolve(new Response(JSON.stringify(body), {
    status: 200, headers: { "content-type": "application/json" },
  }));
}

describe("PromoRedeemer", () => {
  it("requires a fresh human token, redeems, resets, and announces the three-trip expiration", async () => {
    const fetchImpl = vi.fn().mockImplementation(() => ok({
      tripsAdded: 3, expiresAt: "2026-10-20T15:00:00.000Z",
    }));
    const onRedeemed = vi.fn();
    render(<PromoRedeemer session={session} siteKey="site-key" fetchImpl={fetchImpl} onRedeemed={onRedeemed} />);

    fireEvent.change(screen.getByLabelText("Friends and family code"), { target: { value: "os-abcd-2345" } });
    expect(screen.getByRole("button", { name: "Redeem 3 trips" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
    fireEvent.click(screen.getByRole("button", { name: "Redeem 3 trips" }));

    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    const [, init] = fetchImpl.mock.calls[0];
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer account-token");
    expect(new Headers(init.headers).get("x-turnstile-token")).toBe("fresh-human-token");
    expect(JSON.parse(init.body)).toEqual({ code: "os-abcd-2345" });
    expect(await screen.findByRole("status")).toHaveTextContent("3 trips added");
    expect(screen.getByRole("status")).toHaveTextContent("expires Oct 20, 2026");
    expect(onRedeemed).toHaveBeenCalledWith(expect.objectContaining({ tripsAdded: 3 }), session);
    expect(screen.getByRole("button", { name: "Redeem 3 trips" })).toBeDisabled();
  });

  it("guards submission synchronously against double activation", async () => {
    let resolve;
    const fetchImpl = vi.fn().mockReturnValue(new Promise((value) => { resolve = value; }));
    render(<PromoRedeemer session={session} siteKey="site-key" fetchImpl={fetchImpl} />);
    fireEvent.change(screen.getByLabelText("Friends and family code"), { target: { value: "OS-ABCD-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
    const redeem = screen.getByRole("button", { name: "Redeem 3 trips" });
    fireEvent.click(redeem);
    fireEvent.click(redeem);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    resolve(new Response(JSON.stringify({ tripsAdded: 3, expiresAt: "2026-10-20T15:00:00Z" }), { status: 200 }));
    await screen.findByRole("status");
  });

  it("ignores a completed response after the signed-in account changes", async () => {
    let resolve;
    const fetchImpl = vi.fn().mockReturnValue(new Promise((value) => { resolve = value; }));
    const onRedeemed = vi.fn();
    const { rerender } = render(
      <PromoRedeemer session={session} siteKey="site-key" fetchImpl={fetchImpl} onRedeemed={onRedeemed} />,
    );
    fireEvent.change(screen.getByLabelText("Friends and family code"), { target: { value: "OS-ABCD-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
    fireEvent.click(screen.getByRole("button", { name: "Redeem 3 trips" }));
    rerender(<PromoRedeemer
      session={{ access_token: "other-token", user: { id: "user-2" } }}
      siteKey="site-key" fetchImpl={fetchImpl} onRedeemed={onRedeemed}
    />);
    resolve(new Response(JSON.stringify({ tripsAdded: 3, expiresAt: "2026-10-20T15:00:00Z" }), { status: 200 }));
    await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(onRedeemed).not.toHaveBeenCalled();
  });

  it("keeps confirmed redemption successful when the account refresh rejects", async () => {
    const fetchImpl = vi.fn().mockImplementation(() => ok({
      tripsAdded: 3, expiresAt: "2026-10-20T15:00:00.000Z",
    }));
    const onRedeemed = vi.fn().mockRejectedValue(new Error("account refresh failed"));
    render(<PromoRedeemer session={session} siteKey="site-key" fetchImpl={fetchImpl} onRedeemed={onRedeemed} />);

    fireEvent.change(screen.getByLabelText("Friends and family code"), { target: { value: "OS-ABCD-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
    fireEvent.click(screen.getByRole("button", { name: "Redeem 3 trips" }));

    expect(await screen.findByRole("status")).toHaveTextContent("3 trips added");
    await waitFor(() => expect(onRedeemed).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3 trips added");
  });

  it("announces safe errors and has touch-safe focus styling", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: "PROMO_INVALID", message: "That code is not valid for this week." },
    }), { status: 400 }));
    render(<PromoRedeemer session={session} siteKey="site-key" fetchImpl={fetchImpl} />);
    fireEvent.change(screen.getByLabelText("Friends and family code"), { target: { value: "OS-ABCD-2345" } });
    fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
    fireEvent.click(screen.getByRole("button", { name: "Redeem 3 trips" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("not valid for this week");
    const styles = document.querySelector("style").textContent;
    expect(styles).toContain("min-height:44px");
    expect(styles).toContain(":focus-visible");
    expect(styles).toContain("@media(max-width:520px)");
  });
});
