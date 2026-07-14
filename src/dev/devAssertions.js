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
    id: "voting",
    label: "Voting controls mounted",
    test: (root) => !!root.querySelector('[data-testid="vote-control"]'),
  },
];

export function runDevAssertions(root = document) {
  return DEV_ASSERTIONS.map(({ id, label, test }) => {
    try {
      return { id, label, passed: Boolean(test(root)) };
    } catch {
      return { id, label, passed: false };
    }
  });
}
