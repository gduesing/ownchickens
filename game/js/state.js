// Own Chicken Simulator: the save.
// One versioned JSON object in localStorage, plus an export/import code so a
// player can move a game to another device. Nothing is sent anywhere.

export const SAVE_KEY = "ownChickenSimulator.save";
export const VERSION = 1;
const CODE_PREFIX = "OCS1.";

export function newGame() {
  return {
    version: VERSION,
    created: Date.now(),
    lastSeen: Date.now(),
    hours: 7, // Day 1, 7:00 AM
    zip: "",
    cityId: null, // null with general: true = labeled general rules
    general: false,
    practice: false,
    placeName: "",
    yard: { lot: "typical", house: "middle", gap: "typical", rent: "own" },
    unlocked: "rules", // furthest step reached
    tab: "rules",
    wallet: { budget: null, spent: 0, earned: 0 },
    ledger: [],
    permit: { status: "none", fee: 0, prereqs: {}, readyAt: null, sometimes: null },
    coop: { source: null, size: "medium", run: "medium", nests: 1, hens: 4, status: "none", sessionsLeft: 0, sessionsTotal: 0, arrivesAt: null, cost: 0 },
    gear: {}, // id -> { cond: "new"|"used", at: arrival hour, price, where }
    feed: { layer: 0, starter: 0 }, // pounds on hand
    flock: { source: null, stage: "none", count: 0, ordered: 0, roosters: 0, breeds: [], hatchAt: null, arriveAt: null, week: 1, heat: 95, heatLog: {}, pasty: null, pastyDone: {}, cockerels: null, layAt: null, laying: false },
    levels: { feeder: 0, waterer: 0, chickFeed: 0, chickWater: 0 },
    door: { open: true, auto: false },
    eggs: { nest: 0, carton: 0, total: 0, sold: 0, dozens: 0, first: null },
    lowHours: 0, // hours with an empty feeder or waterer in the last day
    chores: { day: 1, done: {}, streak: 0 },
    ach: {},
    seen: {},
    settings: { lowEnd: null, force2D: false },
    log: [],
    finished: false,
  };
}

// Bring an older save up to date. Version 1 is the first.
function migrate(s) {
  if (!s || typeof s !== "object") return null;
  if (s.version === VERSION) return { ...newGame(), ...s };
  return null;
}

export function load() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    return raw ? migrate(JSON.parse(raw)) : null;
  } catch (err) {
    return null;
  }
}

export function save(s) {
  s.lastSeen = Date.now();
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    return true;
  } catch (err) {
    return false;
  }
}

export function clear() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (err) {
    /* storage blocked */
  }
}

// Export code: the save as base64 text the player can copy.
export function exportCode(s) {
  const json = JSON.stringify(s);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return CODE_PREFIX + btoa(bin);
}

export function importCode(code) {
  const text = String(code || "").trim();
  if (!text.startsWith(CODE_PREFIX)) return null;
  try {
    const bin = atob(text.slice(CODE_PREFIX.length));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const s = migrate(JSON.parse(new TextDecoder().decode(bytes)));
    if (!s || typeof s.hours !== "number") return null;
    return s;
  } catch (err) {
    return null;
  }
}
