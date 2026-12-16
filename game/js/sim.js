// Own Chicken Simulator: the clock and what happens as time passes.
// 1 real minute is 1 game hour while you play. When you come back after a
// break, the game catches up feed, water and eggs for up to 3 game days.
// Hens never die, while you play or while you're away.

import { dayOf, hourOf, clamp, plural } from "./util.js";
import { earn } from "./achievements.js";
import { target } from "../lib/lessons/brooder.js";
import { PER_HEN } from "../lib/lessons/feed-water.js";

export const CATCH_UP_HOURS = 72;
export const LAY_RATE = 0.8;

export const owns = (s, id) => !!s.gear[id] && s.gear[id].at <= s.hours;
export const hensInCoop = (s) => (s.flock.stage === "coop" ? s.flock.count : 0);
export const permitOk = (s) => ["approved", "notNeeded", "skipped"].includes(s.permit.status);
export const coopReady = (s) => s.coop.status === "built";

// The chores that count today, in the order they're shown.
export function choresFor(s) {
  const list = [];
  const st = s.flock.stage;
  if (st === "brooder") {
    list.push({ id: "chickFeed", name: "Fill the chick feeder", spot: "brooder", act: "pour" });
    list.push({ id: "chickWater", name: "Fill the chick waterer", spot: "brooder", act: "pour" });
    list.push({ id: "heat", name: "Check the heat", spot: "brooder", act: "look" });
    if (s.flock.pasty && !s.flock.pastyDone[s.flock.week]) list.push({ id: "pasty", name: "Clean a pasty butt", spot: "brooder", act: "reach" });
  }
  if (st === "coop") {
    list.push({ id: "feed", name: "Fill the feeder", spot: "feeder", act: "pour" });
    list.push({ id: "water", name: "Fill the waterer", spot: "waterer", act: "pour" });
    if (owns(s, "autoDoor")) list.push({ id: "door", name: s.door.auto ? "Check the automatic door" : "Set the automatic door", spot: "door", act: "tap" });
    else list.push({ id: "door", name: hourOf(s.hours) >= 18 || hourOf(s.hours) < 5 ? "Close the coop door" : "Open the coop door", spot: "door", act: "tap" });
    if (s.flock.laying) list.push({ id: "eggs", name: "Collect eggs", spot: "nest", act: "reach" });
  }
  return list;
}

function addEvent(events, text, tone = "", extra = {}) {
  events.push({ text, tone, ...extra });
}

// One game hour has passed; H is the hour that just started (total hours).
function hourly(s, H, events) {
  const h = hourOf(H);
  const f = s.flock;

  // deliveries
  Object.entries(s.gear).forEach(([id, g]) => {
    if (!g.announced && g.at <= H) {
      g.announced = true;
      if (g.cond === "new") addEvent(events, `Your new ${g.name.toLowerCase()} was delivered.`, "good");
    }
  });
  if (s.coop.status === "ordered" && s.coop.arrivesAt <= H) {
    s.coop.status = "building";
    addEvent(events, "Your prebuilt coop was delivered. Time to put it together.", "good");
  }

  // permit
  if (s.permit.status === "submitted" && s.permit.readyAt <= H) {
    s.permit.status = "approved";
    addEvent(events, "Your permit was approved!", "good", { ach: earn(s, "permit") });
  }

  // hatching
  if (f.stage === "incubating" && f.hatchAt <= H) {
    const hatched = Math.max(1, Math.round(f.ordered * (0.6 + Math.random() * 0.25)));
    f.stage = "brooder";
    f.count = hatched;
    f.week = 1;
    f.heat = 95;
    f.cockerels = 0;
    for (let i = 0; i < hatched; i++) if (Math.random() < 0.5) f.cockerels++;
    s.levels.chickFeed = 0.5;
    s.levels.chickWater = 0.5;
    addEvent(events, `${plural(hatched, "chick")} hatched out of ${f.ordered} eggs! They go into the brooder.`, "good", { ach: earn(s, "hatched") });
    earn(s, "chicks");
  }

  // a new day at 6 AM
  if (h === 6) {
    const req = choresFor(s);
    if (req.length) {
      const all = req.every((c) => s.chores.done[c.id]);
      s.chores.streak = all ? s.chores.streak + 1 : 0;
      if (s.chores.streak >= 3) {
        const a = earn(s, "streak");
        if (a) addEvent(events, "Three days in a row with every chore done.", "good", { ach: a });
      }
    }
    s.chores = { day: dayOf(H), done: {}, streak: s.chores.streak };
    if (f.stage === "brooder") {
      f.week += 1;
      const t = target(f.week);
      addEvent(events, `The chicks are ${plural(f.week, "week")} old. About ${t}°F under the heat is right now${t <= 70 ? ", so they hardly need heat at all" : ""}.`);
      f.pasty = f.week <= 2 && Math.random() < 0.75;
      if (f.week >= 6 && !f.toldReady) {
        f.toldReady = true;
        addEvent(events, "The chicks are feathered out and ready to move to the coop.", "good");
      }
    }
    if (s.door.auto && owns(s, "autoDoor")) s.door.open = true;
    s.lowHours = 0;
  }

  // the automatic door closes after dusk
  if (h === 21 && s.door.auto && owns(s, "autoDoor")) s.door.open = false;
  if (h === 22 && f.stage === "coop" && s.door.open) {
    addEvent(events, "The pop door was open all night. A raccoon came sniffing around. Close it every night, or get an automatic door.", "bad", { lesson: "popdoor" });
  }

  // hens eat, drink and lay
  const n = hensInCoop(s);
  if (n) {
    s.levels.feeder = Math.max(0, s.levels.feeder - (n * PER_HEN.feedLb) / 24);
    s.levels.waterer = Math.max(0, s.levels.waterer - (n * PER_HEN.waterPints) / 8 / 24);
    if (s.levels.feeder <= 0 || s.levels.waterer <= 0) s.lowHours += 1;
    if (!f.laying && f.layAt != null && f.layAt <= H) {
      f.laying = true;
      addEvent(events, "The hens are checking out the nest boxes. Eggs any day now!", "good");
    }
    if (f.laying && h === 9) {
      const rate = s.lowHours > 4 ? LAY_RATE / 2 : LAY_RATE;
      let laid = 0;
      for (let i = 0; i < n - (f.roosters || 0); i++) if (Math.random() < rate) laid++;
      if (!s.eggs.total && !s.eggs.nest && laid === 0 && n > 0) laid = 1; // the first egg doesn't keep you waiting
      s.eggs.nest = Math.min(s.eggs.nest + laid, n * 3);
      if (laid) addEvent(events, `${plural(laid, "egg")} in the nest boxes.`, "", { quiet: true });
      if (s.lowHours > 4) addEvent(events, "Fewer eggs today: the feeder or waterer ran empty.", "bad");
    }
  }
  if (f.stage === "brooder") {
    s.levels.chickFeed = clamp(s.levels.chickFeed - 1 / 24, 0, 1);
    s.levels.chickWater = clamp(s.levels.chickWater - 1.2 / 24, 0, 1);
  }
}

// Move the clock forward. Returns what happened, oldest first.
export function advance(s, hours) {
  const events = [];
  let left = Math.max(0, hours);
  while (left > 1e-9) {
    const next = Math.floor(s.hours + 1e-9) + 1;
    const step = Math.min(left, next - s.hours);
    s.hours += step;
    left -= step;
    if (Math.abs(s.hours - next) < 1e-9) {
      s.hours = next;
      hourly(s, next, events);
    }
  }
  return events;
}

// Back after a break: catch up at most 3 game days.
export function catchUp(s, realMs) {
  const hours = Math.min(realMs / 60000, CATCH_UP_HOURS);
  const before = { eggs: s.eggs.nest, feeder: s.levels.feeder, water: s.levels.waterer };
  const events = advance(s, hours);
  return { hours, events, before };
}
