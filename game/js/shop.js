// Own Chicken Simulator: the shop, coop sources and prices.
// Prices come from data/cost-assumptions.js (the site's cost calculator), so
// the game and the calculator agree. A few things that file doesn't price
// come from game/data/game-prices.js. All are estimates and labeled that way.
//
// Amazon links appear only on NEW gear (coop, feeder, waterer, auto door,
// brooder kit), in item details and the end-of-slice shopping list. They use
// the site's amazonTag switch in site-config.js: while it is empty they are
// plain Amazon searches with no tracking, like the rest of the site.

import { esc, mid, pickIn } from "./util.js";
import { COOPS, RUNS } from "../lib/builder-parts.js";

const COST = () => window.COST_ASSUMPTIONS || { items: [] };
const P = () => window.OCS_PRICES || {};
const item = (id) => COST().items.find((i) => i.id === id);
const range = (id, tier) => item(id)?.[tier] || [0, 0];

export const PRICE_LABEL = "Prices are estimates: a typical range, check local prices.";

// Same wording as zip-lookup.js, with the link pointed up one folder.
export const DISCLOSURE_HTML = `<p class="ocs-disclosure"><strong>Disclosure:</strong> Some links on this page may be affiliate links, including Amazon links. If you buy through them, Own Chickens may earn a small commission at no extra cost to you. As an Amazon Associate we would earn from qualifying purchases. <a href="../privacy.html#affiliate-disclosure">Full disclosure</a>.</p>`;

export function amazonLink(query, label = "See it on Amazon") {
  const tag = ((window.OWN_CHICKENS_CONFIG?.affiliates || {}).amazonTag || "").trim();
  const url = new URL("https://www.amazon.com/s");
  url.searchParams.set("k", query);
  if (tag) url.searchParams.set("tag", tag);
  const rel = tag ? "sponsored noopener" : "noopener";
  return `<a class="ocs-amazon" href="${esc(url.toString())}" target="_blank" rel="${rel}">${esc(label)}</a>`;
}

const USED_PLACES = ["Craigslist", "Facebook Marketplace", "a neighborhood website"];
const USED_NOTES = ["Works fine, needs a good scrub.", "Like new, the seller's flock moved to a farm.", "A little scuffed but solid.", "Missing a cap, easy to replace."];
export const CLEAN_TIP = "Scrub used gear with hot soapy water and let it dry in the sun before your birds use it. Germs and mites can ride along on secondhand gear.";

/* ------------------------------------------------------------------ */
/* Gear                                                                */
/* ------------------------------------------------------------------ */

export const GEAR = {
  feeder: {
    name: "Feeder",
    why: "A hanging tube feeder. Hang it at about back height so less feed is spilled.",
    newPrice: () => range("feeder", "premium")[0],
    usedRange: () => range("feeder", "budget"),
    cap: { new: 15, used: 10 }, // pounds of feed it holds
    amazon: "hanging chicken feeder",
    needed: true,
  },
  waterer: {
    name: "Waterer",
    why: "A fount waterer on a block, so dirt doesn't get kicked in. Water usually runs out before feed does.",
    newPrice: () => range("waterer", "premium")[0],
    usedRange: () => range("waterer", "budget"),
    cap: { new: 3, used: 1.5 }, // gallons
    amazon: "chicken waterer",
    needed: true,
  },
  brooder: {
    name: "Brooder setup",
    why: "A big tote or stock tank, a heat plate, a chick feeder and a chick waterer. Not needed if you buy point-of-lay pullets.",
    newPrice: () => range("brooder", "premium")[0],
    usedRange: () => range("brooder", "budget"),
    amazon: "chick brooder heat plate kit",
    needed: false,
  },
  autoDoor: {
    name: "Automatic coop door",
    why: "Opens at sunrise and closes after dusk, so you don't have to be home. Still check that it really closed.",
    newPrice: () => range("autoDoor", "premium")[0],
    usedRange: () => [60, 100],
    usedNote: "Used price is the game's guess; our cost data only lists new doors.",
    amazon: "automatic chicken coop door",
    optional: true,
  },
  incubator: {
    name: "Incubator",
    why: "Only if you want to hatch eggs. Most turn the eggs for you.",
    newPrice: () => mid(P().incubator?.new || [60, 150]),
    usedRange: () => P().incubator?.used || [25, 60],
    optional: true,
  },
};

export const SUPPLIES = {
  layer: { name: "Layer feed, 50 lb bag", price: () => mid(range("feedBag", "budget")), lbs: 50, why: "For hens that are laying, or about to. It has the calcium they need for shells." },
  starter: { name: "Chick starter, 50 lb bag", price: () => mid(P().chickStarter?.bag || [18, 30]), lbs: 50, why: "Chicks eat starter, not layer feed. Layer feed has too much calcium for growing birds." },
};

export function usedListing(id) {
  const r = GEAR[id].usedRange();
  return { price: pickIn(r), where: USED_PLACES[Math.floor(Math.random() * USED_PLACES.length)], note: USED_NOTES[Math.floor(Math.random() * USED_NOTES.length)] };
}

/* ------------------------------------------------------------------ */
/* Coop sources                                                        */
/* ------------------------------------------------------------------ */

const capacity = (size) => Math.floor((COOPS[size].w * COOPS[size].d) / 4);
const runFactor = (run) => (RUNS[run].l ? 1 : 0.7);

export const COOP_SOURCES = {
  prebuilt: {
    name: "Delivered prebuilt coop",
    short: "Prebuilt",
    text: "Order a coop with a run and have it delivered. It comes the next morning, and you put it together in one session.",
    sessions: 1,
    cond: "new",
    amazon: "chicken coop with run",
    price: (size, run) => Math.round((mid(range("coopBase", "premium")) + mid(range("coopPerBird", "premium")) * capacity(size)) * runFactor(run) + mid(P().delivery || [0, 100])),
  },
  lumber: {
    name: "Build it from new lumber",
    short: "New lumber",
    text: "Buy lumber, hardware cloth and screws at the home store and build it yourself over three sessions.",
    sessions: 3,
    cond: "new",
    price: (size, run) => Math.round((mid([range("coopBase", "budget")[1], range("coopBase", "premium")[0]]) + mid([range("coopPerBird", "budget")[1], range("coopPerBird", "premium")[0]]) * capacity(size)) * runFactor(run) + range("predatorProofing", "budget")[1]),
  },
  used: {
    name: "Build it from used materials",
    short: "Used materials",
    text: "Pallets, old fencing and leftover lumber from Craigslist, Facebook Marketplace or a neighborhood site. Cheapest, but buy new hardware cloth: old chicken wire doesn't stop raccoons.",
    sessions: 3,
    cond: "used",
    price: (size, run) => Math.round((mid(range("coopBase", "budget")) + mid(range("coopPerBird", "budget")) * capacity(size)) * runFactor(run) + mid(range("predatorProofing", "budget"))),
  },
  shed: {
    name: "Turn a neighbor's old shed into a coop",
    short: "Neighbor's shed",
    text: "A neighbor is selling a small shed. Move it, cut a pop door, add a roost, nest boxes and hardware cloth over the windows. It becomes a roomy 6 x 8 ft coop.",
    sessions: 2,
    cond: "used",
    fixedSize: "large",
    price: (size, run) => Math.round(mid(P().shed || [100, 300]) + range("predatorProofing", "premium")[0] + (RUNS[run].l ? mid(range("coopPerBird", "budget")) * 4 : 0)),
  },
};

/* ------------------------------------------------------------------ */
/* Birds                                                               */
/* ------------------------------------------------------------------ */

export const BIRDS = {
  hatch: { name: "Hatch eggs in an incubator", price: () => mid(P().fertileEggs?.dozen || [10, 30]), per: "dozen fertile eggs from a local farm" },
  chicks: { name: "Buy chicks from a local farmer or feed store", price: () => mid(range("chicks", "budget")), per: "chick" },
  pullets: { name: "Buy point-of-lay pullets", price: () => mid(range("pullets", "budget")), per: "pullet" },
};

export const EGG_PRICE = () => mid(P().eggsDozen || [4, 6]);
