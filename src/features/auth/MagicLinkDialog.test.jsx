import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("../security/TurnstileWidget.jsx", () => ({
  TurnstileWidget: ({ onToken }) => <button onClick={() => onToken("verified-turnstile-token")}>Complete human check</button>,
}));

import { MagicLinkDialog } from "./MagicLinkDialog.jsx";

afterEach(cleanup);

it("submits a trimmed email and shows a sent state", async () => {
  const onSend = vi.fn().mockResolvedValue(undefined);
  render(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: " friend@example.com " } });
  fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
  await waitFor(() => expect(onSend).toHaveBeenCalledWith("friend@example.com", "verified-turnstile-token"));
  const sentStatus = screen.getByRole("status");
  expect(sentStatus).toHaveTextContent("Check your email");
  await waitFor(() => expect(sentStatus).toHaveFocus());
});

it("uses submit gradient stops with AA contrast for white text", () => {
  render(<MagicLinkDialog open onClose={() => {}} onSend={() => {}} />);
  expect(document.querySelector("style").textContent).toContain(
    "linear-gradient(120deg,#A63A24,#5D3BC2)",
  );
});

it("associates a sending error with the email field", async () => {
  const onSend = vi.fn().mockRejectedValue(new Error("That link could not be sent."));
  render(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "friend@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));

  const error = await screen.findByRole("alert");
  expect(error).toHaveTextContent("That link could not be sent.");
  expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-describedby", error.id);
  expect(screen.getByLabelText("Email address")).toHaveAttribute("aria-invalid", "true");
});

it("does not submit a malformed email address", () => {
  const onSend = vi.fn();
  render(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "not-an-email" } });
  fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
  expect(onSend).not.toHaveBeenCalled();
});

it("closes with Escape and returns focus to the prior control", async () => {
  const onClose = vi.fn();
  const { rerender } = render(
    <>
      <button>Open account</button>
      <MagicLinkDialog open={false} onClose={onClose} onSend={() => {}} />
    </>,
  );
  const trigger = screen.getByRole("button", { name: "Open account" });
  trigger.focus();
  rerender(
    <>
      <button>Open account</button>
      <MagicLinkDialog open onClose={onClose} onSend={() => {}} />
    </>,
  );

  expect(screen.getByLabelText("Email address")).toHaveFocus();
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(
    <>
      <button>Open account</button>
      <MagicLinkDialog open={false} onClose={onClose} onSend={() => {}} />
    </>,
  );
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toHaveFocus());
});

it("does not show a stale sent state after closing during submission", async () => {
  let resolveSend;
  const onSend = vi.fn().mockReturnValue(new Promise((resolve) => { resolveSend = resolve; }));
  const { rerender } = render(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);
  fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "friend@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Complete human check" }));
  fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
  expect(screen.getByRole("button", { name: "Sending sign-in link" })).toBeDisabled();

  rerender(<MagicLinkDialog open={false} onClose={() => {}} onSend={onSend} />);
  resolveSend();
  rerender(<MagicLinkDialog open onClose={() => {}} onSend={onSend} />);

  await waitFor(() => expect(screen.queryByText("Check your email")).not.toBeInTheDocument());
  expect(screen.getByLabelText("Email address")).toHaveValue("");
});
