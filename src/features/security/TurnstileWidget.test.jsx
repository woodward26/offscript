import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TurnstileWidget } from "./TurnstileWidget.jsx";

afterEach(() => {
  cleanup();
  delete window.turnstile;
  document.getElementById("offscript-turnstile-script")?.remove();
});

it("supplies the verified token from Turnstile", async () => {
  const onToken = vi.fn();
  window.turnstile = {
    render: vi.fn((_element, options) => {
      options.callback("verified-turnstile-token");
      return "widget-id";
    }),
    remove: vi.fn(),
  };

  render(<TurnstileWidget siteKey="site-key" onToken={onToken} />);

  await waitFor(() => expect(onToken).toHaveBeenCalledWith("verified-turnstile-token"));
  expect(window.turnstile.render).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ sitekey: "site-key" }));
});

it("clears expired tokens and removes the widget on unmount", async () => {
  const onToken = vi.fn();
  let options;
  const remove = vi.fn();
  window.turnstile = {
    render: vi.fn((_element, value) => { options = value; return "widget-id"; }),
    remove,
  };

  const { unmount } = render(<TurnstileWidget siteKey="site-key" onToken={onToken} />);
  await waitFor(() => expect(options).toBeDefined());
  options.callback("verified-turnstile-token");
  options["expired-callback"]();
  expect(onToken).toHaveBeenLastCalledWith("");
  unmount();
  expect(remove).toHaveBeenCalledWith("widget-id");
});

it("renders a status message when no site key is configured", () => {
  const onToken = vi.fn();
  render(<TurnstileWidget siteKey="" onToken={onToken} />);
  expect(screen.getByRole("status")).toHaveTextContent("Human verification is unavailable");
  expect(onToken).toHaveBeenCalledWith("");
});

it("removes a failed script and retries with a fresh script on remount", async () => {
  const first = render(<TurnstileWidget siteKey="site-key" onToken={() => {}} />);
  const failedScript = document.getElementById("offscript-turnstile-script");
  expect(failedScript).toBeInstanceOf(HTMLScriptElement);
  failedScript.dispatchEvent(new Event("error"));
  expect(await screen.findByRole("status")).toHaveTextContent("could not load");
  expect(document.getElementById("offscript-turnstile-script")).toBeNull();
  first.unmount();

  const renderWidget = vi.fn().mockReturnValue("retry-widget-id");
  render(<TurnstileWidget siteKey="site-key" onToken={() => {}} />);
  const retryScript = document.getElementById("offscript-turnstile-script");
  expect(retryScript).toBeInstanceOf(HTMLScriptElement);
  expect(retryScript).not.toBe(failedScript);
  window.turnstile = { render: renderWidget, remove: vi.fn() };
  retryScript.dispatchEvent(new Event("load"));

  await waitFor(() => expect(renderWidget).toHaveBeenCalledTimes(1));
});
