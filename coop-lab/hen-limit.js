// How many hens a city allows, from its entry in data/coop-rules.json.
// No three.js here, so the budget planner can use it before any 3D loads.

const ACRE = 43560;

// Hens allowed on a lot of this size: a number, null (no cap stated) or 0.
export function hensFor(city, lotSqft) {
  const h = city.hens;
  if (!h.tiers) return h.max;
  let tier = h.tiers[0];
  h.tiers.forEach((t) => {
    if (lotSqft >= t.minSqft) tier = t;
  });
  if (tier.perAcre) {
    const n = Math.floor((lotSqft / ACRE) * tier.perAcre);
    return tier.cap ? Math.min(tier.cap, n) : n;
  }
  return tier.hens;
}
