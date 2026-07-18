export const DEV_ASSERTIONS = [
  {
    id: "app",
    label: "Application mounted",
    test: (root) => !!root.querySelector('[data-testid="offscript-app"]'),
  },
  {
    id: "workspace",
    label: "Itinerary workspace mounted",
    test: (root) => !!root.querySelector('[data-testid="itinerary-workspace"]'),
  },
  {
    id: "stops",
    label: "Expected mock stops rendered",
    test: (root) =>
      root.querySelectorAll('[data-testid="itinerary-stop"]').length >= 2,
  },
  {
    id: "compare-bar",
    label: "Compare bar mounted",
    test: (root) => !!root.querySelector('[data-testid="compare-bar"]'),
  },
  {
    id: "phrasebook",
    label: "Phrasebook mounted",
    test: (root) => !!root.querySelector('[data-testid="phrasebook"]'),
  },
  {
    id: "alert-banner",
    label: "Alert banner mounted",
    test: (root) => !!root.querySelector('[data-testid="trip-alert-banner"]'),
  },
  {
    id: "account-state",
    label: "Account state mounted",
    test: (root) => {
      const node = root.querySelector('[data-testid="account-state"]');
      return node?.dataset.accountId === "dev-user" && node?.dataset.admin === "true";
    },
  },
  {
    id: "credit-balance",
    label: "Credit balance mounted",
    test: (root) => {
      const node = root.querySelector('[data-testid="credit-balance"]');
      return node?.dataset.total === "4"
        && node?.dataset.free === "1"
        && node?.dataset.paid === "0"
        && node?.dataset.promotional === "3";
    },
  },
  {
    id: "pricing-panel",
    label: "Pricing panel mounted",
    test: (root) => {
      const node = root.querySelector('[data-testid="pricing-panel"]');
      return ["$4.99", "$11.99", "$29.99"].every((price) => (
        [...(node?.querySelectorAll("button") || [])].some((button) => button.getAttribute("aria-label")?.includes(price))
      ));
    },
  },
  {
    id: "admin-promotion",
    label: "Admin promotion loaded",
    test: (root) => {
      const node = root.querySelector('[data-testid="admin-promo-state"]');
      return node?.dataset.loadState === "success"
        && /^OS-DEMO-\d{4}$/.test(node?.dataset.code || "")
        && node?.dataset.used === "7"
        && node?.dataset.limit === "25";
    },
  },
  {
    id: "promo-redeemer",
    label: "Promotion redeemer mounted",
    test: (root) => !!root.querySelector('[data-testid="promo-redeemer"]'),
  },
  {
    id: "expandable-stop",
    label: "Expandable stop mounted",
    test: (root) => !!root.querySelector('[data-testid="expandable-stop"]'),
  },
  {
    id: "icon-metadata",
    label: "App icon metadata linked",
    test: (root) => {
      const icon = root.querySelector('link[rel="apple-touch-icon"]');
      return icon?.getAttribute("sizes") === "180x180"
        && icon?.getAttribute("href") === "/apple-touch-icon.png";
    },
  },
  {
    id: "stop-controls",
    label: "Stop card controls mounted",
    test: (root) => {
      const controls = [...root.querySelectorAll(".stop-card-summary")];
      return controls.length >= 2 && controls.every((control) => (
        control.tagName === "BUTTON" && control.hasAttribute("aria-expanded")
      ));
    },
  },
];

function afterDomUpdate() {
  return new Promise((resolve) => {
    if (typeof globalThis.requestAnimationFrame === "function") {
      globalThis.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function expansionSnapshot(root) {
  return [...root.querySelectorAll(".stop-card-summary")]
    .map((control) => ({
      control,
      expanded: control.getAttribute("aria-expanded") === "true",
    }));
}

async function restoreExpansionSnapshot(snapshot) {
  let restored = true;
  for (const { control, expanded } of snapshot) {
    if (!expanded && control.getAttribute("aria-expanded") === "true") {
      try {
        control.click();
        await afterDomUpdate();
      } catch { restored = false; }
    }
  }
  for (const { control, expanded } of snapshot) {
    if (expanded && control.getAttribute("aria-expanded") !== "true") {
      try {
        control.click();
        await afterDomUpdate();
      } catch { restored = false; }
    }
  }
  return restored && snapshot.every(({ control, expanded }) => (
    (control.getAttribute("aria-expanded") === "true") === expanded
  ));
}

function scrollSnapshot(root, nodes) {
  const elements = new Set();
  const addAncestors = (node) => {
    for (let current = node; current; current = current.parentElement) elements.add(current);
  };
  nodes.forEach(addAncestors);
  [root.scrollingElement, root.documentElement, root.body].forEach((node) => {
    if (node) elements.add(node);
  });
  const view = root.defaultView || globalThis.window;
  return {
    elements: [...elements].map((element) => ({
      element,
      left: element.scrollLeft,
      top: element.scrollTop,
    })),
    view,
    windowX: view?.scrollX,
    windowY: view?.scrollY,
  };
}

function restoreScrollSnapshot(snapshot) {
  snapshot.elements.forEach(({ element, left, top }) => {
    element.scrollLeft = left;
    element.scrollTop = top;
  });
  const { view, windowX, windowY } = snapshot;
  if (
    typeof view?.scrollTo === "function"
    && (view.scrollX !== windowX || view.scrollY !== windowY)
  ) {
    try { view.scrollTo(windowX, windowY); } catch { /* best-effort viewport restoration */ }
  }
}

async function verifyStopToggle(root) {
  const snapshot = expansionSnapshot(root);
  const control = [...root.querySelectorAll(".stop-card-summary")]
    .find((candidate) => (
      candidate.getAttribute("aria-expanded") === "false"
      && candidate.closest('[data-dev-alert-target="true"]') == null
    ));
  if (!control) return false;
  const panelId = control.getAttribute("aria-controls");
  if (!panelId) return false;
  const findPanel = () => root.getElementById?.(panelId)
    || [...root.querySelectorAll("[id]")].find((candidate) => candidate.id === panelId);
  const previouslyFocused = root.activeElement || globalThis.document?.activeElement;
  const scrolling = scrollSnapshot(root, [control]);
  let expanded = false;
  let restored = false;
  try {
    control.click();
    await afterDomUpdate();
    expanded = control.getAttribute("aria-expanded") === "true" && Boolean(findPanel());
  } finally {
    restored = await restoreExpansionSnapshot(snapshot);
    if (previouslyFocused?.isConnected && typeof previouslyFocused.focus === "function") {
      try { previouslyFocused.focus(); } catch { restored = false; }
    }
    restoreScrollSnapshot(scrolling);
  }
  return expanded && restored;
}

async function verifyAlertNavigation(root) {
  const snapshot = expansionSnapshot(root);
  const action = root.querySelector('[data-dev-action="view-affected-stop"]');
  const target = root.querySelector('[data-dev-alert-target="true"]');
  const control = target?.querySelector(".stop-card-summary");
  if (!action || !control) return false;
  const previouslyFocused = root.activeElement || globalThis.document?.activeElement;
  const scrolling = scrollSnapshot(root, [action, control]);
  const hadSuppression = action.hasAttribute("data-dev-suppress-scroll");
  const previousSuppression = action.getAttribute("data-dev-suppress-scroll");
  let navigated = false;
  let restored = true;
  try {
    action.setAttribute("data-dev-suppress-scroll", "true");
    action.click();
    await afterDomUpdate();
    await afterDomUpdate();
    navigated = control.getAttribute("aria-expanded") === "true"
      && globalThis.document?.activeElement === control;
  } catch {
    navigated = false;
  } finally {
    try { restored = await restoreExpansionSnapshot(snapshot); } catch { restored = false; }
    if (previouslyFocused?.isConnected && typeof previouslyFocused.focus === "function") {
      try { previouslyFocused.focus(); } catch { restored = false; }
    }
    restoreScrollSnapshot(scrolling);
    if (hadSuppression) action.setAttribute("data-dev-suppress-scroll", previousSuppression ?? "");
    else action.removeAttribute("data-dev-suppress-scroll");
  }
  return navigated && restored && snapshot.every(({ control: candidate, expanded }) => (
    (candidate.getAttribute("aria-expanded") === "true") === expanded
  ));
}

export async function runDevAssertions(root = document) {
  const staticResults = DEV_ASSERTIONS.map(({ id, label, test }) => {
    try {
      return { id, label, passed: Boolean(test(root)) };
    } catch {
      return { id, label, passed: false };
    }
  });
  let togglePassed = false;
  let alertPassed = false;
  try { togglePassed = await verifyStopToggle(root); } catch { togglePassed = false; }
  try { alertPassed = await verifyAlertNavigation(root); } catch { alertPassed = false; }
  return [
    ...staticResults,
    { id: "stop-toggle-behavior", label: "Stop expands and restores", passed: togglePassed },
    { id: "alert-navigation-behavior", label: "Alert opens and focuses its stop", passed: alertPassed },
  ];
}
