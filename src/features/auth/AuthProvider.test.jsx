import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch } from "../../lib/authenticatedFetch.js";
import { AccountMenu } from "./AccountMenu.jsx";
import { AuthProvider, useAuth } from "./AuthProvider.jsx";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Probe() {
  const auth = useAuth();
  return (
    <div>
      <div>{auth.loading ? "loading" : auth.account?.balance.total ?? "guest"}</div>
      <button onClick={auth.requireSignIn}>Require sign in</button>
    </div>
  );
}

it("loads an authenticated account", async () => {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "token" } } }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  };
  const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ balance: { total: 1 } }), { status: 200 }));
  render(<AuthProvider client={client} fetchImpl={fetchImpl}><Probe /></AuthProvider>);
  await waitFor(() => expect(screen.getByText("1")).toBeInTheDocument());
});

it("ignores a stale account response after the session changes", async () => {
  let authChange;
  let resolveOld;
  const oldAccount = new Promise((resolve) => { resolveOld = resolve; });
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: "old-token" } } }),
      onAuthStateChange: vi.fn((callback) => {
        authChange = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
    },
  };
  const fetchImpl = vi.fn()
    .mockReturnValueOnce(oldAccount)
    .mockResolvedValueOnce(new Response(JSON.stringify({ balance: { total: 2 } }), { status: 200 }));

  render(<AuthProvider client={client} fetchImpl={fetchImpl}><Probe /></AuthProvider>);
  await waitFor(() => expect(fetchImpl).toHaveBeenCalledTimes(1));
  authChange("SIGNED_IN", { access_token: "new-token" });
  await waitFor(() => expect(screen.getByText("2")).toBeInTheDocument());
  resolveOld(new Response(JSON.stringify({ balance: { total: 1 } }), { status: 200 }));
  await waitFor(() => expect(screen.queryByText("1")).not.toBeInTheDocument());
});

it("opens sign in when an anonymous user requires authentication", async () => {
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn().mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } }),
    },
  };

  render(<AuthProvider client={client}><Probe /></AuthProvider>);
  await waitFor(() => expect(screen.getByText("guest")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: "Require sign in" }));
  expect(screen.getByRole("dialog", { name: "Sign in to OffScript" })).toBeInTheDocument();
});

it("renders a usable anonymous state without config, a client, or global fetch", async () => {
  vi.stubGlobal("fetch", undefined);

  render(<AuthProvider><Probe /></AuthProvider>);

  await waitFor(() => expect(screen.getByText("guest")).toBeInTheDocument());
  expect(screen.getByRole("button", { name: "Require sign in" })).toBeEnabled();
});

describe("authenticatedFetch", () => {
  it("requires a session before making a request", async () => {
    const fetchImpl = vi.fn();
    await expect(authenticatedFetch(fetchImpl, null, "/api/account/me")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: "Sign in to continue.",
    });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("preserves headers and normalizes API failures", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: { code: "ACCOUNT_UNAVAILABLE", message: "Account services are temporarily unavailable." },
    }), { status: 503 }));

    await expect(authenticatedFetch(fetchImpl, { access_token: "token" }, "/api/account/me", {
      headers: new Headers({ "x-request-id": "request-1" }),
    })).rejects.toMatchObject({ code: "ACCOUNT_UNAVAILABLE", status: 503 });
    const headers = fetchImpl.mock.calls[0][1].headers;
    expect(headers.get("authorization")).toBe("Bearer token");
    expect(headers.get("x-request-id")).toBe("request-1");
  });
});

describe("AccountMenu", () => {
  it("offers sign in to a guest", () => {
    const onSignIn = vi.fn();
    render(<AccountMenu session={null} account={null} onSignIn={onSignIn} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
    const css = document.querySelector("style").textContent;
    expect(css).toContain("min-height:44px");
    expect(css).toContain("max-height:calc(100dvh - 5.5rem)");
    expect(css).toContain("overflow-y:auto");
  });

  it("shows credits, promotional expiration, policies, and sign out", async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const onSignOut = vi.fn().mockResolvedValue(undefined);
    render(
      <AccountMenu
        session={{ user: { email: "friend@example.com" } }}
        account={{
          user: { email: "friend@example.com" },
          balance: { total: 4, promotional: 3, promotionalExpiresAt: "2026-09-01T00:00:00.000Z" },
        }}
        onRefresh={onRefresh}
        onSignOut={onSignOut}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /4 credits/i }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1));
    expect(screen.getByText(/Promotional credits expire/)).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Purchases" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Buy trips" })).not.toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Privacy" })).toHaveAttribute("href", "/privacy.html");
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    await waitFor(() => expect(onSignOut).toHaveBeenCalledTimes(1));
  });

  it("shows support only when a validated deployment address is supplied", async () => {
    const { rerender } = render(
      <AccountMenu
        session={{ user: { email: "friend@example.com" } }}
        account={{ balance: { total: 1 } }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /1 credit/i }));
    expect(screen.queryByRole("menuitem", { name: "Support" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /1 credit/i }));

    rerender(
      <AccountMenu
        session={{ user: { email: "friend@example.com" } }}
        account={{ balance: { total: 1 } }}
        supportEmail="help@example.com"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /1 credit/i }));
    expect(await screen.findByRole("menuitem", { name: "Support" })).toHaveAttribute(
      "href",
      "mailto:help@example.com",
    );
  });

  it("renders Buy trips only when a working action is supplied", async () => {
    const onBuyTrips = vi.fn();
    render(
      <AccountMenu
        session={{ user: { email: "friend@example.com" } }}
        account={{ balance: { total: 0, promotional: 0, promotionalExpiresAt: null } }}
        onBuyTrips={onBuyTrips}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /0 credits/i }));
    const buyTrips = await screen.findByRole("menuitem", { name: "Buy trips" });
    fireEvent.click(buyTrips);
    expect(onBuyTrips).toHaveBeenCalledTimes(1);
  });

  it("focuses the first menu item and supports arrow and Escape keys", async () => {
    render(
      <AccountMenu
        session={{ user: { email: "friend@example.com" } }}
        account={{ balance: { total: 1, promotional: 0, promotionalExpiresAt: null } }}
      />,
    );
    const trigger = screen.getByRole("button", { name: /1 credit/i });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });

    const privacy = await screen.findByRole("menuitem", { name: "Privacy" });
    const terms = screen.getByRole("menuitem", { name: "Terms" });
    await waitFor(() => expect(privacy).toHaveFocus());
    fireEvent.keyDown(privacy, { key: "ArrowDown" });
    expect(terms).toHaveFocus();
    fireEvent.keyDown(terms, { key: "ArrowUp" });
    expect(privacy).toHaveFocus();
    fireEvent.keyDown(privacy, { key: "Escape" });
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("keeps the menu mounted during Tab traversal and closes when focus leaves", async () => {
    render(
      <>
        <AccountMenu
          session={{ user: { email: "friend@example.com" } }}
          account={{ balance: { total: 1, promotional: 0, promotionalExpiresAt: null } }}
        />
        <button>After account</button>
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /1 credit/i }));
    const privacy = await screen.findByRole("menuitem", { name: "Privacy" });
    const terms = screen.getByRole("menuitem", { name: "Terms" });
    await waitFor(() => expect(privacy).toHaveFocus());

    fireEvent.keyDown(privacy, { key: "Tab" });
    expect(screen.getByRole("menu")).toBeInTheDocument();
    terms.focus();
    expect(screen.getByRole("menu")).toBeInTheDocument();
    screen.getByRole("button", { name: "After account" }).focus();
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });
});
