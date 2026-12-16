// Own Chicken Simulator: what the player's ZIP allows.
// The lookup and the numbers come from the copied coop-yard.js (the same ZIP
// lookup the Coop Lab builder uses); the summaries, prerequisites and law
// page links come from data/local-laws.json.

import { lookup, activeRules, hensFor, LOTS, layout, zone, place } from "../lib/coop-yard.js";

export const GAME_CAP = 12; // the most hens the game draws, whatever the city allows
export const DISCLAIMER = "A starting point, not legal advice. Rules change, and HOAs, leases and county rules can add more. Check with your city before you buy hens or build.";

let lawsPromise = null;
export function loadLaws() {
  if (!lawsPromise) {
    lawsPromise = fetch("../data/local-laws.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => Object.fromEntries((list || []).map((r) => [r.id, r])))
      .catch(() => ({}));
  }
  return lawsPromise;
}

// Look up a ZIP. Returns { data, found: [cities], place } like the builder.
export async function findZip(zip) {
  return lookup(zip);
}

const EGG_SALE = /\beggs?\b[^.;]*\b(sale|sales|sold|sell|selling)\b|\b(sale|sales|sold|sell|selling)\b[^.;]*\beggs?\b|commercial/i;

function sentences(list) {
  return list
    .flatMap((t) => String(t).split(/(?<=[.;])\s+/))
    .map((t) => t.trim())
    .filter(Boolean);
}

// Everything the game needs to know about the player's rules.
// s is the save; data is coop-rules.json; laws is local-laws.json by id.
export function describe(s, data, laws) {
  const city = !s.general && !s.practice ? data.cities.find((c) => c.id === s.cityId) || null : null;
  const law = city ? laws[city.id] : null;
  const active = activeRules({ city, ans: s.yard, data, place: s.placeName ? { city: s.placeName, state: "" } : null, zip: s.zip });
  const lot = LOTS[s.yard.lot];
  const lotSqft = lot.w * lot.d;
  const cap = city ? hensFor(city, lotSqft) : data.fallback.hens;
  const cityBan = !!city && city.hens.max === 0;
  const lotBan = !!city && !cityBan && cap === 0;
  const R = {
    city,
    law,
    active,
    general: !city,
    practice: s.practice,
    name: city ? `${city.city}, ${city.state}` : s.practice ? "Practice yard" : s.placeName || (s.zip ? `ZIP ${s.zip}` : "Your area"),
    cap,
    gameCap: cap == null ? GAME_CAP : Math.min(cap, GAME_CAP),
    cityBan,
    lotBan,
    lawPage: city ? `../${city.page}` : null,
    summary: law?.summary || "",
  };

  R.hensText = city
    ? cap == null
      ? `No number is stated (${city.hens.src}). The game lets you keep up to ${GAME_CAP}.`
      : cap === 0
        ? cityBan
          ? `Hens aren't allowed in city limits (${city.hens.src}).`
          : `Not on a ${lot.noun} (${city.hens.src}).`
        : `Up to ${cap} on a ${lot.noun}${city.hens.tiers ? ` (${city.hens.src})` : ""}.`
    : `Up to ${cap}: a typical limit, not your city's.`;

  const rooster = city ? city.roosters : { rule: "unclear", src: "Many cities ban roosters. Check yours." };
  R.rooster = { rule: rooster.rule, text: { no: "Not allowed", yes: "Allowed", limited: "Allowed with limits", unclear: "Not clear" }[rooster.rule] || "Not clear", src: rooster.src };

  const permit = city ? city.permit : { rule: "unclear", src: "Many cities need a permit or license. Check yours." };
  R.permit = { rule: permit.rule, src: permit.src };
  const fees = window.OCS_PERMIT_FEES || { standIn: 25, cities: {} };
  const f = city ? fees.cities[city.id] : null;
  R.fee = f ? feeFor(f, s.coop.hens) : fees.standIn;
  R.feeKnown = !!f;
  R.feeNote = f?.note || (f ? "" : `Not listed in our data, so the game charges $${fees.standIn} as a stand-in.`);

  R.setbacks = setbackRows(active, city);
  R.prereqs = law?.prerequisites ? [...law.prerequisites] : [];
  if (s.yard.rent === "rent") R.prereqs.push("Get your landlord's written OK to keep hens.");
  R.ownerOnly = !!city?.owner;
  R.ownerSrc = city?.owner?.src || "";

  const text = law ? sentences([law.summary, ...(law.rules || []), ...(law.prerequisites || [])]) : [];
  R.eggWarn = [...new Set(text.filter((t) => EGG_SALE.test(t)))];
  return R;
}

export function feeFor(f, hens) {
  let fee = f.fee;
  if (f.tiers) fee = (f.tiers.find((t) => hens <= t.upTo) || f.tiers[f.tiers.length - 1]).fee;
  if (f.perHen) fee += f.perHen * hens;
  return fee;
}

function setbackRows(a, city) {
  const rows = [];
  const src = (k) => city?.[k]?.src || "";
  if (a.nb) rows.push({ label: "From neighbors' houses", value: `${a.nb.ft} ft`, src: src("nb"), ours: !!a.nb.typical });
  if (a.line) rows.push({ label: "From lot lines", value: `${a.line.ft} ft`, src: src("line"), ours: !!(a.line.ours || a.line.typical) });
  if (a.rear) rows.push({ label: "From the back lot line", value: `${a.rear.ft} ft`, src: src("rear"), ours: false });
  if (a.own) rows.push({ label: "From your own house", value: `${a.own.ft} ft`, src: src("own"), ours: !!a.own.ours });
  if (a.yard) rows.push({ label: "Where in the yard", value: a.yard.rule === "rear" ? "Back yard only" : a.yard.rule === "rearOrSide" ? "Back or side yard" : "Not the front yard", src: src("yard"), ours: !!(a.yard.ours || a.yard.typical) });
  if (a.closer) rows.push({ label: "Closer to you", value: "Closer to your house than a neighbor's", src: src("closer"), ours: false });
  return rows;
}

// Does a coop and run of this size fit somewhere legal on the lot?
export function fitsYard(R, s, fp) {
  const lay = layout(s.yard);
  const grid = zone(R.active, lay);
  let cells = 0;
  for (let i = 0; i < grid.length; i++) cells += grid[i];
  const spot = cells ? place(grid, lay, fp) : null;
  return { lay, grid, cells, spot };
}
