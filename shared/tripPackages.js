const catalog = {
  single: { key: "single", quantity: 1, amount: 499, recommended: false, note: "A quick city escape" },
  three: { key: "three", quantity: 3, amount: 1199, recommended: true, note: "Best value for most trips" },
  ten: { key: "ten", quantity: 10, amount: 2999, recommended: false, note: "For frequent travelers" },
};

for (const value of Object.values(catalog)) Object.freeze(value);

export const TRIP_PACKAGE_CATALOG = Object.freeze(catalog);
export const TRIP_PACKAGE_LIST = Object.freeze(Object.values(TRIP_PACKAGE_CATALOG));

export function getTripPackage(key) {
  const value = Object.prototype.hasOwnProperty.call(TRIP_PACKAGE_CATALOG, key)
    ? TRIP_PACKAGE_CATALOG[key]
    : null;
  if (!value) throw new Error("UNKNOWN_PACKAGE");
  return value;
}

export function formatUsd(cents) {
  return `$${(Math.round(cents) / 100).toFixed(2)}`;
}
