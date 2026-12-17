// Own Chicken Simulator: ZIP lookup and yard rules.
// Copied from coop-lab/coop-yard.js. The ZIP lookup, the rule numbers and the
// "where may the coop go" math are unchanged; the page wiring and 3D yard
// drawing were taken out, and the game draws the yard itself.
//
// The rules come from data/coop-rules.json, which tools/build_coop_rules.py
// builds from the site's local laws data. Every number there keeps the
// sentence it came from. ZIPs outside the cities we track get typical
// numbers, labeled as such.
//
// One unit is one foot. In lot coordinates u runs across the lot (0 is the
// middle) and v runs from the street (0) to the back lot line (D).

const ACRE = 43560;

/* ------------------------------------------------------------------ */
/* Questions                                                           */
/* ------------------------------------------------------------------ */

export const LOTS = {
  small: { w: 40, d: 110, label: "Small city lot", detail: "40 x 110 ft", noun: "small city lot" },
  typical: { w: 60, d: 130, label: "Typical", detail: "60 x 130 ft", noun: "typical lot" },
  large: { w: 80, d: 150, label: "Large", detail: "80 x 150 ft", noun: "large lot" },
  half: { w: 99, d: 220, label: "About ½ acre", detail: "99 x 220 ft", noun: "half-acre lot" },
  acre: { w: 150, d: 291, label: "1 acre", detail: "150 x 291 ft", noun: "1-acre lot" },
};

export const HOUSE = {
  front: { label: "Near the street" },
  middle: { label: "Middle of the lot" },
  back: { label: "Toward the back" },
};

export const GAPS = {
  close: { side: 5, rear: 15, label: "Close (5 ft)" },
  typical: { side: 10, rear: 30, label: "Typical (10 ft)" },
  far: { side: 25, rear: 50, label: "Far (25 ft)" },
};

export const RENT = {
  own: { label: "I own it" },
  rent: { label: "I rent" },
};

export const QUESTIONS = [
  { key: "lot", name: "Lot size", options: LOTS, note: (v) => `${LOTS[v].detail}, about ${sqft(LOTS[v].w * LOTS[v].d)} sq ft.` },
  { key: "house", name: "Where your house sits", options: HOUSE },
  { key: "gap", name: "Neighbors' houses from your lot lines", options: GAPS },
  { key: "rent", name: "Your home", options: RENT },
];

export const sqft = (n) => Math.round(n).toLocaleString("en-US");
export const ftText = (n) => `${Number.isInteger(n) ? n : n.toFixed(1)} ft`;

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

let dataPromise = null;
export function loadRules() {
  if (!dataPromise) {
    dataPromise = fetch("../data/coop-rules.json")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  }
  return dataPromise;
}

export const norm = (v) =>
  String(v || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^st /, "saint ")
    .replace(/^city of /, "");

async function placesForZip(zip) {
  try {
    const r = await fetch(`https://api.zippopotam.us/us/${zip}`);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.places || []).map((p) => ({ city: p["place name"], state: p["state abbreviation"] }));
  } catch (err) {
    return [];
  }
}

export async function lookup(zip) {
  const data = await loadRules();
  if (!data) return { error: "We couldn't load the rules just now. Try again in a moment." };
  const found = data.cities.filter((c) => c.zips.includes(zip));
  let places = [];
  if (!found.length) {
    places = await placesForZip(zip);
    places.forEach((p) => {
      data.cities
        .filter((c) => c.state === p.state && c.names.map(norm).includes(norm(p.city)))
        .forEach((c) => {
          if (!found.includes(c)) found.push(c);
        });
    });
  }
  return { data, found, place: places[0] || null };
}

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

// The numbers the yard is drawn from, with where each came from.
export function activeRules(state) {
  const c = state.city;
  const lot = LOTS[state.ans.lot];
  const lotSqft = lot.w * lot.d;
  if (!c) {
    const f = state.data.fallback;
    return {
      typical: true,
      name: state.place ? `${state.place.city}, ${state.place.state}` : `ZIP ${state.zip}`,
      hens: f.hens,
      roosters: "unclear",
      permit: "unclear",
      nb: { ft: f.nb, typical: true },
      line: { ft: f.line, typical: true },
      rear: null,
      own: { ft: 4, ours: true },
      yard: { rule: "rear", typical: true },
      closer: false,
      owner: false,
      lotSqft,
    };
  }
  return {
    typical: false,
    name: `${c.city}, ${c.state}`,
    hens: hensFor(c, lotSqft),
    roosters: c.roosters.rule,
    permit: c.permit.rule,
    nb: c.nb ? { ft: c.nb.ft } : null,
    line: c.line ? { ft: c.line.ft } : { ft: 3, ours: true },
    rear: c.rear ? { ft: c.rear.ft } : null,
    own: c.own ? { ft: c.own.ft } : { ft: 4, ours: true },
    yard: c.yard?.rule ? { rule: c.yard.rule } : { rule: "notFront", ours: true },
    closer: !!c.closer,
    owner: !!c.owner,
    lotSqft,
  };
}

/* ------------------------------------------------------------------ */
/* The yard: houses, lines and where the coop may go                   */
/* ------------------------------------------------------------------ */

function rectDist(u, v, r) {
  const du = Math.max(r.u0 - u, 0, u - r.u1);
  const dv = Math.max(r.v0 - v, 0, v - r.v1);
  return Math.hypot(du, dv);
}

export function layout(ans) {
  const lot = LOTS[ans.lot];
  const W = lot.w;
  const D = lot.d;
  const side = Math.max(5, Math.round(W * 0.12));
  const hw = Math.min(56, W - 2 * side);
  const hd = 30;
  const front = ans.house === "front" ? 20 : ans.house === "middle" ? Math.round((D - hd) / 2) : Math.max(20, D - hd - 22);
  const house = { u0: -hw / 2, u1: hw / 2, v0: front, v1: front + hd };
  const g = GAPS[ans.gap];
  const nw = 36;
  const neighbors = [
    { u0: W / 2 + g.side, u1: W / 2 + g.side + nw, v0: 25, v1: 55, label: "Neighbor's house" },
    { u0: -W / 2 - g.side - nw, u1: -W / 2 - g.side, v0: 25, v1: 55, label: "Neighbor's house" },
    { u0: -22, u1: 22, v0: D + g.rear, v1: D + g.rear + 30, label: "Neighbor's house" },
  ];
  return { W, D, house, neighbors };
}

export function zone(rules, lay) {
  const { W, D, house, neighbors } = lay;
  const side = rules.line.ft;
  const back = rules.rear ? rules.rear.ft : side;
  const nb = rules.nb ? rules.nb.ft : 0;
  const own = rules.own.ft;
  const minV = rules.yard.rule === "rear" ? house.v1 : house.v0;
  const grid = new Uint8Array(W * D);
  for (let j = 0; j < D; j++) {
    const v = j + 0.5;
    for (let i = 0; i < W; i++) {
      const u = -W / 2 + i + 0.5;
      let ok = Math.abs(u) <= W / 2 - side && v <= D - back && v >= minV;
      if (ok) {
        const dOwn = rectDist(u, v, house);
        ok = dOwn >= own;
        if (ok && (nb || rules.closer)) {
          const dN = Math.min(...neighbors.map((n) => rectDist(u, v, n)));
          if (dN < nb) ok = false;
          if (rules.closer && dOwn >= dN) ok = false;
        }
      }
      grid[j * W + i] = ok ? 1 : 0;
    }
  }
  return grid;
}

// Where the coop and run fit, preferring a spot with room around it and
// close to the house. fp is the footprint size in feet: { l, w }.
export function place(grid, lay, fp) {
  const { W, D, house } = lay;
  const S = new Int32Array((W + 1) * (D + 1));
  for (let j = 0; j < D; j++) {
    for (let i = 0; i < W; i++) {
      S[(j + 1) * (W + 1) + i + 1] = grid[j * W + i] + S[j * (W + 1) + i + 1] + S[(j + 1) * (W + 1) + i] - S[j * (W + 1) + i];
    }
  }
  const all = (i0, j0, a, b) => {
    if (i0 < 0 || j0 < 0 || i0 + a > W || j0 + b > D) return false;
    const s = S[(j0 + b) * (W + 1) + i0 + a] - S[j0 * (W + 1) + i0 + a] - S[(j0 + b) * (W + 1) + i0] + S[j0 * (W + 1) + i0];
    return s === a * b;
  };
  const hu = (house.u0 + house.u1) / 2;
  let best = null;
  [0, 1].forEach((rot) => {
    const a = Math.ceil(rot ? fp.w : fp.l);
    const b = Math.ceil(rot ? fp.l : fp.w);
    for (let j0 = 0; j0 + b <= D; j0++) {
      for (let i0 = 0; i0 + a <= W; i0++) {
        if (!all(i0, j0, a, b)) continue;
        const cu = -W / 2 + i0 + a / 2;
        const cv = j0 + b / 2;
        let score = -Math.hypot(cu - hu, cv - house.v1) * 0.05;
        if (all(i0 - 3, j0 - 3, a + 6, b + 6)) score += 4;
        if (all(i0 - 6, j0 - 6, a + 12, b + 12)) score += 2;
        if (rot === 0) score += 0.2;
        if (!best || score > best.score) best = { rot, cu, cv, score, rect: { u0: cu - a / 2, u1: cu + a / 2, v0: cv - b / 2, v1: cv + b / 2 } };
      }
    }
  });
  return best;
}

