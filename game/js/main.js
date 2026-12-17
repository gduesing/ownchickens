// Own Chicken Simulator: the game screens and the daily loop.
// Steps: 1 Rules, 2 Permit, 3 Coop, 4 Shop (budget and gear), 5 Chicks,
// 6 Chores, 7 Eggs. Everything is saved in this browser (state.js).

import { $, esc, money, plural, clamp, mid, dayOf, hourOf, clockText, nextMorning } from "./util.js";
import * as store from "./state.js";
import { loadRules, QUESTIONS, LOTS } from "../lib/coop-yard.js";
import { loadLaws, findZip, describe, fitsYard, DISCLAIMER, GAME_CAP } from "./rules.js";
import { GEAR, SUPPLIES, COOP_SOURCES, BIRDS, EGG_PRICE, PRICE_LABEL, DISCLOSURE_HTML, CLEAN_TIP, amazonLink, usedListing } from "./shop.js";
import { ACHIEVEMENTS, earn } from "./achievements.js";
import { advance, catchUp, choresFor, owns, permitOk, coopReady, CATCH_UP_HOURS } from "./sim.js";
import { designOf } from "./yard.js";
import { COOPS, RUNS, nestsNeeded } from "../lib/builder-parts.js";
import { designChecks, footprint } from "../lib/coop-builder.js";
import { target, verdict, SAY, PARTS as BROODER_TIPS } from "../lib/lessons/brooder.js";
import { TIPS as LOCK_TIPS } from "../lib/lessons/lock-up.js";
import { TIPS as FEED_TIPS } from "../lib/lessons/feed-water.js";
import { TIPS as CHECK_TIPS } from "../lib/lessons/daily-check.js";

const STEPS = [
  { id: "rules", label: "Rules" },
  { id: "permit", label: "Permit" },
  { id: "coop", label: "Coop" },
  { id: "shop", label: "Shop" },
  { id: "chicks", label: "Chicks" },
  { id: "chores", label: "Chores" },
  { id: "eggs", label: "Eggs" },
];
const PASTY_TIP = "Pasty butt: droppings dry and plug a young chick's vent. Wipe it gently with a warm, damp paper towel until it comes off, and check again tomorrow. It's most common in the first week or two.";
const SPEEDUP = "The game speeds things up. In real life chicks need about 6 to 8 weeks in the brooder, eggs take 21 days to hatch, and pullets start laying at around 18 to 22 weeks.";

const app = {
  s: null,
  data: null,
  laws: {},
  R: null,
  view: null,
  busy: false,
  lookup: null, // the last ZIP lookup, before a city is picked
  listings: {}, // used listings the player is looking at
  lastTick: Date.now(),
  armed: null, // a button waiting for a second tap
};

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

async function start() {
  app.s = store.load() || store.newGame();
  const [data, laws] = await Promise.all([loadRules(), loadLaws()]);
  app.data = data;
  app.laws = laws || {};
  if (!data) {
    $("#step").innerHTML = `<div class="ocs-card bad"><p>We couldn't load the rules just now. Check your connection and reload the page.</p></div>`;
    return;
  }
  refreshRules();
  await makeView();
  wireUi();
  // back after a break: catch up feed, water and eggs for up to 3 game days
  const away = Date.now() - (app.s.lastSeen || Date.now());
  if (started() && away > 60000) welcomeBack(away);
  app.lastTick = Date.now();
  render();
  setInterval(tick, 1000);
  setInterval(() => store.save(app.s), 10000);
}

const started = () => app.s.unlocked !== "rules";

function refreshRules() {
  const s = app.s;
  app.R = s.zip || s.practice ? describe(s, app.data, app.laws) : null;
  if (started()) settlePermit();
}

// The permit step only shows when the player's real city requires a permit
// (or requires one in some situations). Cities that don't, ZIPs on general
// rules (our data can't say) and practice mode skip it entirely.
function permitApplies(R = app.R) {
  return !!R && !R.practice && !R.general && (R.permit.rule === "yes" || R.permit.rule === "sometimes");
}
function permitShown() {
  const s = app.s;
  if (!permitApplies()) return false;
  return !(app.R.permit.rule === "sometimes" && s.permit.sometimes === false);
}
function settlePermit() {
  const P = app.s.permit;
  if (!permitApplies() && (!P.status || P.status === "none")) P.status = app.R?.practice ? "skipped" : "notNeeded";
}

/* ------------------------------------------------------------------ */
/* The view: 3D, or 2D when WebGL can't start                          */
/* ------------------------------------------------------------------ */

function autoLowEnd() {
  const mem = navigator.deviceMemory || 8;
  const cores = navigator.hardwareConcurrency || 8;
  const small = Math.min(screen.width, screen.height) < 500;
  return mem <= 4 || cores <= 4 || (small && (window.devicePixelRatio || 1) >= 3);
}
const lowEndOn = () => (app.s.settings.lowEnd == null ? autoLowEnd() : app.s.settings.lowEnd);

async function makeView() {
  const opts = { lowEnd: lowEndOn(), onPick, onLost: () => fallTo2D("The 3D view stopped, so the game switched to the 2D view.") };
  let view = null;
  if (!app.s.settings.force2D) {
    try {
      const { createView3D } = await import("./view3d.js");
      view = createView3D($("#scene"), opts);
    } catch (err) {
      view = null;
    }
  }
  if (!view) {
    view = await make2D(opts);
    if (!app.s.settings.force2D) toast("3D isn't available here, so you're playing the 2D view.");
  }
  app.view = view;
  document.body.classList.toggle("ocs-2d", view.kind === "2d");
  view.sync(app.s);
}

async function make2D(opts) {
  // a canvas that tried WebGL can't switch to 2D, so use a fresh one
  const old = $("#scene");
  const c = document.createElement("canvas");
  c.id = "scene";
  c.className = old.className;
  c.setAttribute("aria-label", old.getAttribute("aria-label") || "");
  c.setAttribute("role", "img");
  old.replaceWith(c);
  const { createView2D } = await import("./view2d.js");
  return createView2D(c, opts);
}

async function fallTo2D(msg) {
  app.view = await make2D({ lowEnd: lowEndOn(), onPick });
  document.body.classList.add("ocs-2d");
  app.view.sync(app.s);
  toast(msg);
}

function onPick(what) {
  const id = { feeder: "feed", waterer: "water", nest: "eggs", brooder: "chickFeed", stand: null }[what];
  if (what === "stand") return go("eggs");
  const c = choresFor(app.s).find((x) => x.id === id || (what === "brooder" && x.spot === "brooder" && !app.s.chores.done[x.id]));
  if (c && !app.s.chores.done[c.id]) doChore(c.id);
  else if (what === "brooder") go("chicks");
}

/* ------------------------------------------------------------------ */
/* Money: one wallet                                                   */
/* ------------------------------------------------------------------ */

const balance = () => (app.s.wallet.budget == null ? null : app.s.wallet.budget - app.s.wallet.spent + app.s.wallet.earned);
function canPay(amount) {
  const b = balance();
  return b == null || b >= amount - 0.001;
}
function pay(amount, label) {
  const s = app.s;
  s.wallet.spent = Math.round((s.wallet.spent + amount) * 100) / 100;
  s.ledger.push({ day: dayOf(s.hours), label, amount: -amount });
}
function earnMoney(amount, label) {
  const s = app.s;
  s.wallet.earned = Math.round((s.wallet.earned + amount) * 100) / 100;
  s.ledger.push({ day: dayOf(s.hours), label, amount });
}
const short = (amount) => `Not enough left in your budget for ${money(amount)}. Raise your budget in the Shop, or look for it used.`;

/* ------------------------------------------------------------------ */
/* The clock                                                           */
/* ------------------------------------------------------------------ */

function tick() {
  const now = Date.now();
  const gap = now - app.lastTick;
  app.lastTick = now;
  if (document.hidden || !started()) return;
  if (gap > 60000) return welcomeBack(gap);
  const before = Math.floor(app.s.hours);
  const events = advance(app.s, gap / 60000);
  if (Math.floor(app.s.hours) !== before) afterTime(events);
  renderHud();
}

function afterTime(events) {
  events.forEach(showEvent);
  app.view.sync(app.s);
  store.save(app.s);
  render();
}

function showEvent(e) {
  if (e.quiet) return;
  toast(e.text, e.tone);
  if (e.ach) achToast(e.ach);
  if (e.lesson === "popdoor") lesson("Close the pop door", LOCK_TIPS.popdoor, "lockup");
}

function skipTo(hours, label) {
  if (app.busy) return;
  const s = app.s;
  if (hours <= s.hours) return;
  const events = advance(s, hours - s.hours);
  const shown = events.filter((e) => !e.quiet);
  shown.slice(-4).forEach(showEvent);
  if (shown.length > 4) toast(`…and ${shown.length - 4} more things happened.`);
  if (label) toast(label);
  app.view.sync(s);
  store.save(s);
  render();
}

function welcomeBack(ms) {
  const s = app.s;
  const eggsBefore = s.eggs.nest;
  const { hours, events } = catchUp(s, ms);
  app.lastTick = Date.now();
  app.view.sync(s);
  store.save(s);
  render();
  const laid = Math.max(0, s.eggs.nest - eggsBefore);
  const lines = [];
  if (s.flock.stage === "coop") {
    lines.push(`${plural(laid, "new egg")} in the nest boxes.`);
    lines.push(`The feeder has ${s.levels.feeder.toFixed(1)} lb and the waterer ${s.levels.waterer.toFixed(1)} gallons.`);
    if (s.levels.feeder <= 0 || s.levels.waterer <= 0) lines.push("Something ran empty, so laying slowed down. The hens are fine.");
  }
  if (s.flock.stage === "brooder") lines.push("The chicks ate and drank from the brooder. Top them up.");
  [...new Set(events.filter((e) => !e.quiet && !/egg/.test(e.text)).map((e) => e.text))].slice(-4).forEach((t) => lines.push(t));
  const capped = hours >= CATCH_UP_HOURS - 0.01;
  modal(
    "Welcome back",
    `<p>${capped ? "You were away a while, so the game caught up the most it does: 3 game days." : `${plural(Math.round(hours), "game hour")} passed while you were away.`} Your birds are fine. Hens never die while you're away.</p>${lines.length ? `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}`
  );
}

/* ------------------------------------------------------------------ */
/* Rendering                                                           */
/* ------------------------------------------------------------------ */

function unlockedSteps() {
  const s = app.s;
  const out = { rules: true };
  if (!started()) return out;
  out.permit = permitShown();
  out.coop = out.shop = out.chicks = true;
  out.chores = s.flock.stage !== "none";
  out.eggs = s.flock.stage === "coop";
  return out;
}

function stepDone(id) {
  const s = app.s;
  return {
    rules: started(),
    permit: permitOk(s),
    coop: coopReady(s),
    shop: s.wallet.budget != null && owns(s, "feeder") && owns(s, "waterer"),
    chicks: s.flock.stage === "coop",
    chores: s.chores.streak > 0,
    eggs: s.eggs.dozens > 0,
  }[id];
}

function go(id) {
  if (!unlockedSteps()[id]) return;
  app.s.tab = id;
  const v = { chicks: app.s.flock.stage === "brooder" || app.s.flock.stage === "incubating" ? "brooder" : null, coop: "coop", eggs: app.s.eggs.carton >= 12 ? "stand" : "coop", chores: app.s.flock.stage === "brooder" ? "brooder" : "coop" }[id];
  if (v && app.view.currentView() !== v) app.view.setView(v);
  render();
  $("#step").scrollTop = 0;
}

function render() {
  renderHud();
  const un = unlockedSteps();
  const tab = un[app.s.tab] ? app.s.tab : "rules";
  $("#steps").innerHTML = STEPS.filter((st) => st.id !== "permit" || permitShown()).map((st, i) => {
    const locked = !un[st.id];
    const done = !locked && stepDone(st.id);
    return `<button type="button" class="ocs-tab${st.id === tab ? " on" : ""}${done ? " done" : ""}" data-act="tab" data-arg="${st.id}"${locked ? " disabled" : ""} aria-current="${st.id === tab ? "step" : "false"}"><span class="n">${done ? "✓" : i + 1}</span>${st.label}</button>`;
  }).join("");
  const fn = { rules: rulesStep, permit: permitStep, coop: coopStep, shop: shopStep, chicks: chicksStep, chores: choresStep, eggs: eggsStep }[tab];
  $("#step").innerHTML = fn();
  document.querySelectorAll("#step [data-busy]").forEach((b) => (b.disabled = app.busy));
}

function renderHud() {
  const s = app.s;
  const b = balance();
  $("#hudDay").textContent = `Day ${dayOf(s.hours)}`;
  $("#hudClock").textContent = clockText(s.hours);
  $("#hudMoney").textContent = b == null ? `${money(s.wallet.spent)} spent` : `${money(b)} left`;
  $("#hudMoney").classList.toggle("low", b != null && b < 0);
  $("#hudEggs").textContent = `${s.eggs.carton + s.eggs.nest}`;
  $("#hudAch").textContent = `${Object.keys(s.ach).length}/${ACHIEVEMENTS.length}`;
}

const card = (body, cls = "") => `<div class="ocs-card ${cls}">${body}</div>`;
const aOrAn = (label) => `${/^(8|11|18|[aeiou])/i.test(String(label)) ? "an" : "a"} ${esc(label)}`;
const btn = (act, label, { arg = "", cls = "", busy = false, disabled = false } = {}) =>
  `<button type="button" class="ocs-btn ${cls}" data-act="${act}"${arg !== "" ? ` data-arg="${esc(arg)}"` : ""}${busy ? " data-busy" : ""}${disabled ? " disabled" : ""}>${label}</button>`;
const disclaimer = () => `<p class="ocs-disclaimer">${esc(DISCLAIMER)}</p>`;
const lawLink = () => (app.R?.lawPage ? `<a class="ocs-link" href="${esc(app.R.lawPage)}" target="_blank" rel="noopener">${esc(app.R.city.city)} chicken law page</a>` : "");
const est = (x) => `<span class="ocs-est" title="${esc(PRICE_LABEL)}">${money(x)}</span>`;

/* ----- 1. Rules ----- */

function rulesStep() {
  const s = app.s;
  const R = app.R;
  if (!s.zip && !s.practice) return zipForm();
  if (!R) return zipForm();
  const rows = [
    ["Hen limit", R.hensText],
    ["Roosters", `${R.rooster.text}. ${R.rooster.src}`],
    ["Permit", `${{ yes: "Required", no: "Not required", sometimes: "Sometimes required", unclear: "Not clear" }[R.permit.rule] || "Not clear"}. ${R.permit.src}${permitApplies(R) ? "" : R.practice ? "" : " The game skips the permit step for this ZIP."}`],
    ...R.setbacks.map((r) => [r.label, `${r.value}${r.ours ? " (a typical rule, not your city's)" : ""}${r.src ? `. ${r.src}` : ""}`]),
  ];
  if (R.ownerOnly) rows.push(["Owners only", R.ownerSrc || "Only property owners can keep hens."]);
  const head = R.practice
    ? `<h2>Practice yard</h2><p>General rules for practice: up to ${R.cap} hens and typical setbacks. Nothing here is a real city's law.</p>`
    : R.general
      ? `<h2>${esc(R.name)}: general rules</h2><p class="ocs-flag">We don't have this ZIP's city rules yet, so the game uses general rules. Your city's real rules may be different.</p>`
      : `<h2>${esc(R.name)}</h2>${R.summary ? `<p>${esc(R.summary)}</p>` : ""}`;
  let ban = "";
  if (R.cityBan) {
    ban = card(`<h3>Hens aren't allowed here</h3><p>${esc(R.name)} doesn't allow backyard hens in city limits (${esc(R.city.hens.src)}). Some people work to change local rules, or keep hens at a friend's place outside the city. You can still play in practice mode with general rules.</p>${s.unlocked === "rules" ? btn("practice", "Play in practice mode", { cls: "primary" }) : ""}`, "bad");
  } else if (R.lotBan) {
    ban = card(`<h3>Not on a ${esc(LOTS[s.yard.lot].noun)}</h3><p>${esc(R.hensText)} Try a bigger lot size below, or play in practice mode.</p>${s.unlocked === "rules" ? btn("practice", "Play in practice mode") : ""}`, "bad");
  }
  const canGo = !R.cityBan && !R.lotBan && R.cap !== 0;
  return `
    ${card(`${head}<dl class="ocs-rules">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>${lawLink() ? `<p>${lawLink()}</p>` : ""}${disclaimer()}`)}
    ${ban}
    ${s.unlocked === "rules" ? yardQuestions() : ""}
    <div class="ocs-row">
      ${s.unlocked === "rules" && canGo ? btn("confirmRules", `These are my rules. Next: ${permitApplies() ? "Permit" : "Coop"}`, { cls: "primary" }) : ""}
      ${s.unlocked === "rules" ? btn("changeZip", "Change ZIP") : s.wallet.spent ? `<p class="ocs-note">To try another ZIP, start a new game from the menu.</p>` : btn("changeZip", "Change ZIP")}
    </div>`;
}

function zipForm() {
  const L = app.lookup;
  let picks = "";
  if (L?.found?.length > 1) {
    picks = card(`<h3>ZIP ${esc(L.zip)} covers more than one city</h3><p>Pick the city you live in.</p><div class="ocs-row">${L.found.map((c) => btn("pickCity", `${esc(c.city)}, ${esc(c.state)}`, { arg: c.id })).join("")}</div>`);
  } else if (L && !L.found?.length && !L.error) {
    picks = card(`<h3>We don't have rules for ${esc(L.place ? `${L.place.city}, ${L.place.state}` : `ZIP ${L.zip}`)} yet</h3><p>You can play with general rules. They're labeled as general everywhere, so you know they aren't your city's.</p>${btn("useGeneral", "Use general rules", { cls: "primary" })}`, "warn");
  } else if (L?.error) {
    picks = card(`<p>${esc(L.error)}</p>`, "bad");
  }
  return `
    ${card(`<h2>Where's your backyard?</h2><p>Enter your ZIP to see what your city allows: how many hens, roosters, permits and how far from the neighbors.</p>
      <form class="ocs-zip" data-form="zip"><label for="zipIn">ZIP code</label><div class="ocs-row"><input id="zipIn" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" autocomplete="postal-code" value="${esc(L?.zip || app.s.zip || "")}" required /><button class="ocs-btn primary" type="submit">Look up</button></div></form>
      <p class="ocs-note">Try 53703 (Madison, WI) to see a city with a permit and a state registration step.</p>`)}
    ${picks}
    ${yardQuestions()}`;
}

function yardQuestions() {
  const s = app.s;
  return card(`<h3>Your yard</h3><p class="ocs-note">Setbacks depend on your lot, so the game asks.</p>${QUESTIONS.map(
    (q) => `<label class="ocs-field"><span>${esc(q.name)}</span><select data-field="yard.${q.key}">${Object.entries(q.options).map(([k, o]) => `<option value="${k}"${s.yard[q.key] === k ? " selected" : ""}>${esc(o.label)}${o.detail ? ` (${esc(o.detail)})` : ""}</option>`).join("")}</select></label>`
  ).join("")}`);
}

/* ----- 2. Permit ----- */

function permitStep() {
  const s = app.s;
  const R = app.R;
  const P = s.permit;
  if (P.status === "approved") return card(`<h2>Permit approved</h2><p>${R.practice ? "Practice permit." : R.general ? "Your permit came through." : `Your ${esc(R.name)} permit came through.`} Birds can come home once the coop and brooder are ready.</p>${lawLink()}`, "good");
  if (P.status === "notNeeded") return card(`<h2>No permit needed</h2><p>${esc(R.permit.src)}</p><p class="ocs-note">Other rules, like the hen limit and setbacks, still apply.</p>${lawLink()}`, "good");
  if (P.status === "skipped") return card(`<h2>Practice: no permit</h2><p>Practice mode skips the permit. In a real city, check whether you need one.</p>`, "good");
  if (P.status === "submitted") {
    const left = Math.max(0, P.readyAt - s.hours);
    return card(`<h2>Application sent</h2><p>You paid ${money(P.fee)}. Review time varies by city; our data doesn't list real review times, so the game picks 2 to 5 days.</p><div class="ocs-bar"><span style="width:${clamp(100 - (left / (P.readyAt - P.sentAt || 1)) * 100, 3, 100)}%"></span></div><p>About ${plural(Math.ceil(left / 24), "day")} to go. Meanwhile, pick a coop and set your budget.</p>${btn("skip", "Skip ahead to the decision", { arg: P.readyAt, busy: true })}`);
  }
  if (R.permit.rule === "sometimes" && P.sometimes == null) {
    return card(`<h2>Do you need a permit?</h2><p>It depends: ${esc(R.permit.src)}</p><div class="ocs-row">${btn("sometimes", "My situation needs one", { arg: "yes" })}${btn("sometimes", "It doesn't apply to me", { arg: "no" })}</div>${lawLink()}`);
  }
  const fee = R.fee;
  const prereqs = R.prereqs;
  const allDone = prereqs.every((_, i) => P.prereqs[i]);
  return `${card(`<h2>Apply for your permit</h2>
    <p>${R.general ? "General rules: many cities need a permit or license. The game has you apply so you see how it works." : esc(R.permit.src)}</p>
    <p><strong>Fee: ${money(fee)}</strong>${R.feeKnown ? (R.feeNote ? ` (${esc(R.feeNote)})` : " from the city's listed fee") : ` <span class="ocs-flag">${esc(R.feeNote)}</span>`}</p>
    ${prereqs.length ? `<h3>Do these first</h3><ul class="ocs-checks">${prereqs.map((p, i) => `<li><label><input type="checkbox" data-act="prereq" data-arg="${i}"${P.prereqs[i] ? " checked" : ""} /> ${esc(p)}</label></li>`).join("")}</ul>` : ""}
    <div class="ocs-row">${btn("applyPermit", `Pay ${money(fee)} and apply`, { cls: "primary", disabled: !allDone || !canPay(fee) })}</div>
    ${!allDone ? `<p class="ocs-note">Check off each step to apply.</p>` : ""}${!canPay(fee) ? `<p class="ocs-note">${short(fee)}</p>` : ""}
    ${lawLink() ? `<p>${lawLink()}</p>` : ""}`)}`;
}

/* ----- 3. Coop ----- */

function coopChecks() {
  const s = app.s;
  const R = app.R;
  const d = designOf(s);
  const out = [];
  const cap = R.cap;
  if (cap != null && s.coop.hens > cap) out.push({ tone: "bad", title: "Too many hens", text: `${R.practice ? "Practice rules allow" : `${R.name} allows`} up to ${cap} on your lot.` });
  else out.push({ tone: "good", title: "Hen limit", text: `${plural(s.coop.hens, "hen")}${cap != null ? `, within the limit of ${cap}` : ""}.` });
  const fit = fitsYard(R, s, footprint(d));
  if (!fit.spot) out.push({ tone: "bad", title: "Doesn't fit a legal spot", text: "With your city's setbacks, a coop and run this size has no legal spot on your lot. Try a smaller run or coop." });
  else out.push({ tone: "good", title: "Fits a legal spot", text: `There's room for it in the back of your lot, away from the neighbors (${R.setbacks.map((r) => `${r.label.toLowerCase()} ${r.value}`).slice(0, 2).join(", ") || "typical setbacks"}).` });
  designChecks(d).forEach((c) => {
    if (c.tone === "bad" || c.tone === "warn" || c.tone === "good") out.push(c);
  });
  return out;
}

function coopStep() {
  const s = app.s;
  const C = s.coop;
  const R = app.R;
  if (C.status === "built") {
    return card(`<h2>Coop built</h2><p>${esc(COOP_SOURCES[C.source].name)}: ${aOrAn(COOPS[C.size].label)} coop, ${C.run === "none" ? "no run" : `${aOrAn(RUNS[C.run].label)} run`} and ${plural(C.nests, "nest box", "nest boxes")}, for up to ${plural(C.hens, "hen")}.</p><p class="ocs-note">${esc(LOCK_TIPS.window)}</p>`, "good");
  }
  if (C.status === "ordered") {
    return card(`<h2>Coop on the way</h2><p>Your prebuilt coop arrives tomorrow at 6 AM.</p>${btn("skip", "Skip ahead to delivery", { arg: C.arrivesAt, busy: true })}`);
  }
  if (C.status === "building") {
    const done = C.sessionsTotal - C.sessionsLeft;
    return card(`<h2>Building the coop</h2><p>${esc(COOP_SOURCES[C.source].name)}. ${C.source === "prebuilt" ? "Put it together and level it." : `Session ${done + 1} of ${C.sessionsTotal}. Each one takes about 3 hours.`}</p><div class="ocs-bar"><span style="width:${Math.max(4, (done / C.sessionsTotal) * 100)}%"></span></div>${btn("buildSession", C.source === "prebuilt" ? "Put it together" : "Work on the coop", { cls: "primary", busy: true })}`);
  }
  const cap = R.gameCap;
  const fixed = COOP_SOURCES[C.source]?.fixedSize;
  const size = fixed || C.size;
  const checks = coopChecks();
  const bad = checks.some((c) => c.tone === "bad");
  const sources = Object.entries(COOP_SOURCES)
    .map(([id, src]) => {
      const price = src.price(src.fixedSize || C.size, C.run);
      const on = C.source === id;
      return `<label class="ocs-choice${on ? " on" : ""}"><input type="radio" name="coopSource" data-act="coopSource" data-arg="${id}"${on ? " checked" : ""} /><span class="t">${esc(src.name)}</span><span class="p">${est(price)} · ${src.cond === "used" ? "used" : "new"} · ${plural(src.sessions, "session")}</span><span class="d">${esc(src.text)}</span>${on && src.amazon ? `<details class="ocs-details"><summary>Item details</summary><p>Look for a coop rated for ${plural(s.coop.hens, "hen")}, with hardware cloth (not chicken wire) on the run and windows, and a latch raccoons can't open.</p><p>${amazonLink(src.amazon, "See prebuilt coops on Amazon")}</p>${DISCLOSURE_HTML}</details>` : ""}</label>`;
    })
    .join("");
  const src = COOP_SOURCES[C.source];
  const price = src ? src.price(size, C.run) : 0;
  return `
    ${card(`<h2>Pick your coop</h2><p>Plan the flock first, then the coop. The plan shows in your yard.</p>
      <label class="ocs-field"><span>Hens you plan to keep</span><span class="ocs-stepper">${btn("hens", "−", { arg: -1 })}<output>${C.hens}</output>${btn("hens", "+", { arg: 1 })}</span></label>
      <p class="ocs-note">${R.cap == null ? `No limit is listed; the game lets you keep up to ${GAME_CAP}.` : `${R.practice || R.general ? "General rules allow" : "Your city allows"} up to ${R.cap}.`}${cap < (R.cap ?? 99) ? ` The game draws up to ${cap}.` : ""}</p>
      <label class="ocs-field"><span>Coop</span><select data-field="coop.size"${fixed ? " disabled" : ""}>${Object.entries(COOPS).map(([k, c]) => `<option value="${k}"${size === k ? " selected" : ""}>${c.label} (up to ${Math.floor((c.w * c.d) / 4)} hens inside)</option>`).join("")}</select></label>
      <label class="ocs-field"><span>Run</span><select data-field="coop.run">${["small", "medium", "large"].map((k) => `<option value="${k}"${C.run === k ? " selected" : ""}>${RUNS[k].label}</option>`).join("")}</select></label>
      <label class="ocs-field"><span>Nest boxes</span><span class="ocs-stepper">${btn("nests", "−", { arg: -1 })}<output>${C.nests}</output>${btn("nests", "+", { arg: 1 })}</span></label>
      <p class="ocs-note">About 1 nest box for every 3 to 4 hens: ${plural(nestsNeeded(C.hens), "box", "boxes")} for ${plural(C.hens, "hen")}.</p>`)}
    ${card(`<h3>Where it comes from</h3><div class="ocs-choices">${sources}</div><p class="ocs-note">${esc(PRICE_LABEL)}</p>`)}
    ${card(`<h3>Checked against ${R.practice ? "practice rules" : R.general ? "general rules" : `${esc(R.name)} rules`}</h3><ul class="ocs-checklist">${checks.map((c) => `<li class="${c.tone}"><strong>${esc(c.title)}.</strong> ${esc(c.text)}</li>`).join("")}</ul>`, bad ? "bad" : "")}
    <div class="ocs-row">${src ? btn("buyCoop", `${C.source === "prebuilt" ? "Order it" : "Buy the materials"} for ${money(price)}`, { cls: "primary", disabled: bad || !canPay(price) }) : `<p class="ocs-note">Pick where the coop comes from.</p>`}</div>
    ${src && !canPay(price) ? `<p class="ocs-note">${short(price)}</p>` : ""}`;
}

/* ----- 4. Shop ----- */

function suggestBudget() {
  const s = app.s;
  let t = s.wallet.spent;
  if (!s.coop.cost && s.coop.source) t += COOP_SOURCES[s.coop.source].price(s.coop.size, s.coop.run);
  ["feeder", "waterer", "brooder"].forEach((id) => !s.gear[id] && (t += GEAR[id].newPrice()));
  t += SUPPLIES.layer.price() + SUPPLIES.starter.price() + BIRDS.chicks.price() * s.coop.hens;
  return Math.ceil((t * 1.15) / 50) * 50;
}

function shopStep() {
  const s = app.s;
  const W = s.wallet;
  if (W.budget == null) {
    const sug = suggestBudget();
    return card(`<h2>Set your budget</h2><p>One wallet for the whole game, and it can match what you'd really spend. What you've paid so far (${money(W.spent)}) comes out of it.</p>
      <label class="ocs-field"><span>Budget</span><input type="number" inputmode="numeric" min="${Math.ceil(W.spent)}" step="10" id="budgetIn" value="${Math.max(sug, Math.ceil(W.spent))}" /></label>
      <p class="ocs-note">A starter setup like yours runs about ${money(sug)} in our cost estimates. ${esc(PRICE_LABEL)}</p>
      ${btn("setBudget", "Set my budget", { cls: "primary" })}`);
  }
  const b = balance();
  const gear = Object.entries(GEAR)
    .map(([id, g]) => {
      const have = s.gear[id];
      const L = app.listings[id];
      const newP = g.newPrice();
      let body;
      if (have) {
        const arrived = have.at <= s.hours;
        body = `<p class="ok">${arrived ? "Owned" : "On the way, arrives tomorrow morning"} (${have.cond}, ${money(have.price)}${have.where ? ` from ${esc(have.where)}` : ""}).</p>${!arrived ? btn("skip", "Skip ahead to delivery", { arg: have.at, busy: true }) : ""}`;
      } else {
        body = `<div class="ocs-row">${btn("buyNew", `New ${money(newP)}`, { arg: id, disabled: !canPay(newP) })}${btn("findUsed", L ? "Look for another" : "Look for a used one", { arg: id })}</div>${L ? `<div class="ocs-listing"><p><strong>${money(L.price)}</strong> on ${esc(L.where)}: "${esc(L.note)}"</p>${btn("buyUsed", `Buy used for ${money(L.price)}`, { arg: id, disabled: !canPay(L.price) })}</div>` : ""}`;
      }
      const details = `<details class="ocs-details"><summary>Item details</summary><p>${esc(g.why)}</p>${g.usedNote ? `<p class="ocs-note">${esc(g.usedNote)}</p>` : ""}${g.amazon ? `<p>New: ${amazonLink(g.amazon, `See new ${g.name.toLowerCase()}s on Amazon`)}</p>${DISCLOSURE_HTML}` : ""}<p class="ocs-note">Used: look on Craigslist, Facebook Marketplace or a neighborhood website.</p></details>`;
      return `<li class="ocs-item"><div class="h"><strong>${esc(g.name)}</strong>${g.optional ? ` <span class="tag">optional</span>` : g.needed ? ` <span class="tag need">needed</span>` : ""}</div>${body}${details}</li>`;
    })
    .join("");
  const supplies = Object.entries(SUPPLIES)
    .map(([id, x]) => `<li class="ocs-item"><div class="h"><strong>${esc(x.name)}</strong> <span class="tag">${s.feed[id]} lb on hand</span></div><p class="ocs-note">${esc(x.why)}</p>${btn("buySupply", `Buy for ${money(x.price())}`, { arg: id, disabled: !canPay(x.price()) })}</li>`)
    .join("");
  return `
    ${card(`<h2>Shop</h2><div class="ocs-wallet"><span>Budget ${money(W.budget)}</span><span>Spent ${money(W.spent)}</span>${W.earned ? `<span>Earned ${money(W.earned)}</span>` : ""}<strong class="${b < 0 ? "low" : ""}">${money(b)} left</strong></div>
      <details class="ocs-details"><summary>Change budget</summary><label class="ocs-field"><span>Budget</span><input type="number" min="${Math.ceil(W.spent)}" step="10" id="budgetIn" value="${W.budget}" /></label>${btn("setBudget", "Update")}</details>
      <p class="ocs-note">New gear is delivered the next morning. Used gear you pick up today. ${esc(PRICE_LABEL)}</p>`)}
    ${card(`<h3>Gear</h3><ul class="ocs-items">${gear}</ul>`)}
    ${card(`<h3>Feed</h3><ul class="ocs-items">${supplies}</ul>`)}`;
}

/* ----- 5. Chicks ----- */

function chicksStep() {
  const s = app.s;
  const f = s.flock;
  const R = app.R;
  if (f.stage === "incubating") {
    const left = Math.max(0, f.hatchAt - s.hours);
    return card(`<h2>Eggs in the incubator</h2><p>${plural(f.ordered, "fertile egg")} from a local farm. The incubator keeps them warm and turns them. Don't open it in the last few days.</p><p>About ${plural(Math.ceil(left), "game hour")} to hatching.</p><p class="ocs-note">${esc(SPEEDUP)}</p>${btn("skip", "Skip ahead to hatching", { arg: f.hatchAt, busy: true })}`);
  }
  if (f.stage === "brooder") return brooderPanel();
  if (f.stage === "coop") {
    return card(`<h2>Your flock</h2><p>${plural(f.count, "bird")} in the coop${f.roosters ? `, ${plural(f.roosters, "rooster")} among them` : ""}. ${f.laying ? "They're laying." : f.layAt != null ? "They'll start laying soon." : ""}</p><p class="ocs-note">${esc(CHECK_TIPS.count)}</p>`, "good");
  }
  // no birds yet
  const gate = [];
  if (!permitOk(s)) gate.push("Your permit has to come through before birds come home.");
  if (s.wallet.budget == null) gate.push("Set your budget in the Shop first.");
  const ready = !gate.length;
  const hasB = owns(s, "brooder");
  const hasI = owns(s, "incubator");
  const starter = s.feed.starter > 0;
  const forCoop = coopReady(s) && owns(s, "feeder") && owns(s, "waterer") && s.feed.layer > 0;
  const n = Math.min(s.coop.hens, R.gameCap || GAME_CAP);
  const eggsP = BIRDS.hatch.price();
  const chickP = BIRDS.chicks.price() * n;
  const pulletP = BIRDS.pullets.price() * n;
  const need = (ok, text) => `<li class="${ok ? "good" : "bad"}">${esc(text)}</li>`;
  return `
    ${gate.length ? card(`<ul class="ocs-checklist">${gate.map((g) => `<li class="bad">${esc(g)}</li>`).join("")}</ul>`, "warn") : ""}
    ${card(`<h2>Where your birds come from</h2><p>Planning for ${plural(n, "hen")} (change it on the Coop step).</p>`)}
    ${card(`<h3>Hatch eggs in an incubator</h3><p>A dozen fertile eggs from a local farm, ${est(eggsP)}. Not every egg hatches, and about half the chicks will be roosters.</p><ul class="ocs-checklist">${need(hasI, "An incubator (Shop)")}${need(hasB, "A brooder setup (Shop)")}${need(starter, "Chick starter feed (Shop)")}</ul>${btn("birds", `Buy eggs for ${money(eggsP)}`, { arg: "hatch", cls: "primary", disabled: !ready || !hasI || !hasB || !starter || !canPay(eggsP) })}`)}
    ${card(`<h3>Chicks from a local farmer</h3><p>${plural(n, "day-old chick")}, ${est(BIRDS.chicks.price())} each. Sexed pullets, but now and then one turns out to be a rooster.</p><ul class="ocs-checklist">${need(hasB, "A brooder setup (Shop)")}${need(starter, "Chick starter feed (Shop)")}</ul>${btn("birds", `Buy ${plural(n, "chick")} for ${money(chickP)}`, { arg: "chicks", cls: "primary", disabled: !ready || !hasB || !starter || !canPay(chickP) })}`)}
    ${card(`<h3>Shortcut: point-of-lay pullets</h3><p>Young hens about ready to lay, ${est(BIRDS.pullets.price())} each. They skip the brooder and go straight to the coop.</p><ul class="ocs-checklist">${need(coopReady(s), "A finished coop")}${need(owns(s, "feeder") && owns(s, "waterer"), "A feeder and a waterer (Shop)")}${need(s.feed.layer > 0, "Layer feed (Shop)")}</ul>${btn("birds", `Buy ${plural(n, "pullet")} for ${money(pulletP)}`, { arg: "pullets", disabled: !ready || !forCoop || !canPay(pulletP) })}`)}
    ${!canPay(chickP) || !canPay(eggsP) ? `<p class="ocs-note">If something is greyed out for money, raise your budget in the Shop.</p>` : ""}`;
}

function brooderPanel() {
  const s = app.s;
  const f = s.flock;
  const t = target(f.week);
  const checked = s.chores.done.heat;
  const v = verdict(f.heat, f.week);
  const ready = f.week >= 6;
  const moveNeeds = [
    [coopReady(s), "The coop is built"],
    [owns(s, "feeder") && owns(s, "waterer"), "A feeder and a waterer have arrived"],
    [s.feed.layer > 0, "You have layer feed"],
  ];
  return `
    ${card(`<h2>Chicks in the brooder</h2><p>${plural(f.count, "chick")}, ${plural(f.week, "week")} old (one game day is one brooder week).</p>
      <div class="ocs-heat"><span>Heat under the plate</span>${btn("heat", "−5°F", { arg: -5 })}<output>${f.heat}°F</output>${btn("heat", "+5°F", { arg: 5 })}</div>
      ${checked ? `<p class="ocs-say ${SAY[v][1]}">${esc(SAY[v][0])}</p>` : `<p class="ocs-note">Do the "Check the heat" chore to see how the chicks are doing.</p>`}
      <p class="ocs-note">Rule of thumb: about 95°F the first week, 5°F less each week. Right now that's about ${t}°F.</p>
      <p class="ocs-note">${esc(BROODER_TIPS.room)}</p>`)}
    ${f.pasty && !f.pastyDone[f.week] ? card(`<h3>A chick has pasty butt</h3><p>${esc(PASTY_TIP)}</p><p>Do the "Clean a pasty butt" chore.</p>`, "warn") : ""}
    ${card(`<h3>Moving day</h3>${ready ? `<p>They're feathered out and ready to move.</p>` : `<p>Chicks move to the coop at about 6 weeks old: day ${6 - f.week} more in the game.</p>`}<ul class="ocs-checklist">${moveNeeds.map(([ok, txt]) => `<li class="${ok ? "good" : "bad"}">${esc(txt)}</li>`).join("")}</ul>${btn("moveToCoop", "Move them to the coop", { cls: "primary", busy: true, disabled: !ready || moveNeeds.some(([ok]) => !ok) })}${!ready ? btn("skip", "Skip to the next morning", { arg: nextMorning(s.hours), busy: true }) : ""}<p class="ocs-note">${esc(SPEEDUP)}</p>`)}`;
}

/* ----- 6. Chores ----- */

function choresStep() {
  const s = app.s;
  const list = choresFor(s);
  const h = hourOf(s.hours);
  const allDone = list.length && list.every((c) => s.chores.done[c.id]);
  const items = list
    .map((c) => {
      const done = !!s.chores.done[c.id];
      return `<li class="${done ? "done" : ""}">${btn("chore", `${done ? "✓ " : ""}${esc(c.name)}`, { arg: c.id, busy: true, cls: done ? "" : "primary", disabled: done && c.id !== "door" })}</li>`;
    })
    .join("");
  return `
    ${card(`<h2>Day ${dayOf(s.hours)} chores</h2><p class="ocs-note">Tap a chore and the keeper walks over and does it. It counts when they finish.</p><ul class="ocs-chores">${items}</ul>
      ${allDone ? `<p class="ok">Every chore is done for today.</p>` : ""}
      ${s.flock.stage === "coop" && !owns(s, "autoDoor") && h >= 17 ? `<p class="ocs-note">Close the pop door after the hens go in at dusk. ${esc(LOCK_TIPS.popdoor)}</p>` : ""}
      <p class="ocs-note">The daily loop: morning chores, then buy or sell, then the next day.</p>
      <div class="ocs-row">${btn("nextDay", armed("nextDay") ? "Skip them and go to the next day" : "Next day", { cls: allDone ? "primary" : armed("nextDay") ? "danger" : "", busy: true })}</div>`)}
    ${s.flock.stage === "coop" ? levelsCard() : ""}`;
}

function levelsCard() {
  const s = app.s;
  const fc = GEAR.feeder.cap[s.gear.feeder?.cond] || 15;
  const wc = GEAR.waterer.cap[s.gear.waterer?.cond] || 3;
  const n = s.flock.count;
  return card(`<h3>Feed and water</h3><p>Feeder: ${s.levels.feeder.toFixed(1)} of ${fc} lb. Waterer: ${s.levels.waterer.toFixed(1)} of ${wc} gal. Layer feed on hand: ${s.feed.layer} lb.</p><p class="ocs-note">${plural(n, "hen")} eat about ${(n * 0.25).toFixed(2).replace(/\.?0+$/, "")} lb of feed and drink about ${((n * 1) / 8).toFixed(2).replace(/\.?0+$/, "")} gallons a day. ${esc(FEED_TIPS.first)}</p>`);
}

/* ----- 7. Eggs ----- */

function eggsStep() {
  const s = app.s;
  const R = app.R;
  const E = s.eggs;
  const price = EGG_PRICE();
  const warn = R.eggWarn.length
    ? card(`<h3>Check before you sell</h3><p>${esc(R.name)}'s rules mention egg sales:</p><ul>${R.eggWarn.map((w) => `<li>${esc(w)}</li>`).join("")}</ul><p class="ocs-note">The game lets you sell, but check what your city allows first.</p>${lawLink()}`, "warn")
    : "";
  return `
    ${card(`<h2>Eggs</h2><p>${plural(E.nest, "egg")} in the nest boxes, ${plural(E.carton, "egg")} in the carton. ${plural(E.total, "egg")} collected so far.</p>${!s.flock.laying ? `<p class="ocs-note">No eggs yet. The hens will start soon; keep up with the chores.</p>` : ""}${E.nest ? `<p class="ocs-note">${esc(LOCK_TIPS.nest)}</p>` : ""}`)}
    ${card(`<h3>Sell a dozen to the neighbors</h3><p>Neighbors pay about ${est(price)} a dozen for fresh backyard eggs.</p>${btn("sellDozen", E.carton >= 12 ? `Sell a dozen for ${money(price)}` : `Need ${12 - E.carton} more eggs for a dozen`, { cls: "primary", busy: true, disabled: E.carton < 12 })}${disclaimer()}`)}
    ${warn}
    ${s.finished ? card(`<h3>First slice done</h3><p>You collected your first egg and sold your first dozen.</p>${btn("endScreen", "See your summary and real-life shopping list", { cls: "primary" })}`, "good") : ""}`;
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

const ACTIONS = {
  tab: (id) => go(id),
  async lookupZip(zip) {
    zip = String(zip || "").trim();
    if (!/^\d{5}$/.test(zip)) return toast("Enter a 5-digit ZIP code.", "bad");
    app.lookup = { zip, loading: true };
    const res = await findZip(zip);
    app.lookup = { zip, ...res };
    if (res.found?.length === 1) return ACTIONS.pickCity(res.found[0].id);
    render();
  },
  pickCity(id) {
    const s = app.s;
    s.zip = app.lookup?.zip || s.zip;
    s.cityId = id;
    s.general = false;
    s.practice = false;
    s.placeName = "";
    app.lookup = null;
    refreshRules();
    earnAch("rules");
    save();
  },
  useGeneral() {
    const s = app.s;
    const L = app.lookup;
    s.zip = L.zip;
    s.cityId = null;
    s.general = true;
    s.practice = false;
    s.placeName = L.place ? `${L.place.city}, ${L.place.state}` : "";
    app.lookup = null;
    refreshRules();
    earnAch("rules");
    save();
  },
  practice() {
    const s = app.s;
    s.practice = true;
    s.cityId = null;
    s.general = true;
    refreshRules();
    earnAch("practice");
    save();
  },
  changeZip() {
    const s = app.s;
    s.zip = "";
    s.cityId = null;
    s.general = false;
    s.practice = false;
    s.unlocked = "rules";
    app.R = null;
    app.lookup = null;
    save();
  },
  confirmRules() {
    const s = app.s;
    s.unlocked = "permit";
    s.coop.hens = Math.min(s.coop.hens, app.R.gameCap || GAME_CAP) || 1;
    s.coop.nests = nestsNeeded(s.coop.hens);
    app.lastTick = Date.now();
    settlePermit();
    s.tab = permitShown() ? "permit" : "coop";
    toast(`The clock is running: 1 real minute is 1 game hour.${permitShown() ? "" : app.R.practice ? " Practice mode has no permit step." : app.R.general ? " We don't know your city's permit rule, so the game skips the permit. Check with your city." : " Your city doesn't require a permit, so there's no permit step."}`);
    save();
  },
  noPermit() {
    app.s.permit.status = "notNeeded";
    app.s.tab = "coop";
    toast("No permit for your situation, so there's no permit step. The hen limit and setbacks still apply.");
    save();
  },
  sometimes(v) {
    app.s.permit.sometimes = v === "yes";
    if (v !== "yes") return ACTIONS.noPermit();
    save();
  },
  prereq(i, el) {
    app.s.permit.prereqs[i] = el.checked;
    save();
  },
  applyPermit() {
    const s = app.s;
    const fee = app.R.fee;
    if (!canPay(fee)) return toast(short(fee), "bad");
    pay(fee, "Permit fee");
    const days = 2 + Math.floor(Math.random() * 4);
    Object.assign(s.permit, { status: "submitted", fee, sentAt: s.hours, readyAt: s.hours + days * 24 });
    toast(`Application sent. The city's review takes time; in the game, about ${plural(days, "day")}.`);
    save();
  },
  hens(d) {
    const s = app.s;
    s.coop.hens = clamp(s.coop.hens + Number(d), 1, app.R.gameCap || GAME_CAP);
    s.coop.nests = Math.max(s.coop.nests, nestsNeeded(s.coop.hens));
    syncAndSave();
  },
  nests(d) {
    app.s.coop.nests = clamp(app.s.coop.nests + Number(d), 1, 4);
    syncAndSave();
  },
  coopSource(id) {
    const s = app.s;
    s.coop.source = id;
    if (COOP_SOURCES[id].fixedSize) s.coop.size = COOP_SOURCES[id].fixedSize;
    syncAndSave();
  },
  buyCoop() {
    const s = app.s;
    const C = s.coop;
    const src = COOP_SOURCES[C.source];
    if (!src || coopChecks().some((c) => c.tone === "bad")) return;
    const price = src.price(C.size, C.run);
    if (!canPay(price)) return toast(short(price), "bad");
    pay(price, src.name);
    C.cost = price;
    C.sessionsTotal = src.sessions;
    C.sessionsLeft = src.sessions;
    if (C.source === "prebuilt") {
      C.status = "ordered";
      C.arrivesAt = nextMorning(s.hours);
      toast("Ordered. It's delivered tomorrow at 6 AM.");
    } else {
      C.status = "building";
      toast(C.source === "shed" ? "You bought the shed. Time to move it and fix it up." : "Materials bought. Time to build.");
    }
    earnAch("legal");
    if (src.cond === "used") earnAch("thrifty");
    syncAndSave();
  },
  async buildSession() {
    await busy(async () => {
      await app.view.buildSession();
      const s = app.s;
      s.coop.sessionsLeft = Math.max(0, s.coop.sessionsLeft - 1);
      const events = advance(s, 3);
      events.forEach(showEvent);
      if (!s.coop.sessionsLeft) {
        s.coop.status = "built";
        earnAch("built");
        toast("The coop is done!", "good");
        lesson("Coop safety", `${LOCK_TIPS.window} ${LOCK_TIPS.gate}`, "coopSafety");
      } else toast(`Session done. ${plural(s.coop.sessionsLeft, "session")} to go.`);
    });
  },
  setBudget() {
    const s = app.s;
    const v = Math.round(Number($("#budgetIn")?.value));
    if (!isFinite(v) || v <= 0) return toast("Enter a budget in dollars.", "bad");
    if (v < s.wallet.spent) return toast(`Your budget can't be less than what you've already spent (${money(s.wallet.spent)}).`, "bad");
    const first = s.wallet.budget == null;
    s.wallet.budget = v;
    if (first) earnAch("budget");
    toast(`Budget set to ${money(v)}.`);
    save();
  },
  buyNew(id) {
    const s = app.s;
    const g = GEAR[id];
    const price = g.newPrice();
    if (s.wallet.budget == null) return toast("Set your budget first.", "bad");
    if (!canPay(price)) return toast(short(price), "bad");
    pay(price, `New ${g.name.toLowerCase()}`);
    s.gear[id] = { cond: "new", at: nextMorning(s.hours), price, where: "", name: g.name };
    toast(`Ordered a new ${g.name.toLowerCase()}. It's delivered tomorrow morning.`);
    syncAndSave();
  },
  findUsed(id) {
    app.listings[id] = usedListing(id);
    render();
  },
  buyUsed(id) {
    const s = app.s;
    const L = app.listings[id];
    if (!L) return;
    if (s.wallet.budget == null) return toast("Set your budget first.", "bad");
    if (!canPay(L.price)) return toast(short(L.price), "bad");
    pay(L.price, `Used ${GEAR[id].name.toLowerCase()}`);
    s.gear[id] = { cond: "used", at: s.hours, price: L.price, where: L.where, name: GEAR[id].name, announced: true };
    delete app.listings[id];
    earnAch("thrifty");
    lesson("Cleaning used gear", CLEAN_TIP, "cleanUsed");
    syncAndSave();
  },
  buySupply(id) {
    const s = app.s;
    const x = SUPPLIES[id];
    const price = x.price();
    if (s.wallet.budget == null) return toast("Set your budget first.", "bad");
    if (!canPay(price)) return toast(short(price), "bad");
    pay(price, x.name);
    s.feed[id] += x.lbs;
    toast(`${x.name}: ${s.feed[id]} lb on hand.`);
    save();
  },
  birds(kind) {
    const s = app.s;
    const f = s.flock;
    const n = Math.min(s.coop.hens, app.R.gameCap || GAME_CAP);
    const price = kind === "hatch" ? BIRDS.hatch.price() : BIRDS[kind].price() * n;
    if (!canPay(price)) return toast(short(price), "bad");
    pay(price, kind === "hatch" ? "A dozen fertile eggs" : kind === "chicks" ? `${n} chicks` : `${n} pullets`);
    f.source = kind;
    if (kind === "hatch") {
      Object.assign(f, { stage: "incubating", ordered: 12, hatchAt: s.hours + 72 });
      toast("The eggs are in the incubator. They hatch in about 3 game days.");
      app.view.setView("brooder");
    } else if (kind === "chicks") {
      Object.assign(f, { stage: "brooder", count: n, week: 1, heat: 95, pasty: Math.random() < 0.6, cockerels: n >= 4 && Math.random() < 0.35 ? 1 : 0 });
      s.levels.chickFeed = 0.3;
      s.levels.chickWater = 0.3;
      earnAch("chicks");
      toast(`You brought home ${plural(n, "chick")}. Into the brooder they go.`);
      app.view.setView("brooder");
      lesson("The brooder", `${BROODER_TIPS.plate} ${BROODER_TIPS.room}`, "brooder");
    } else {
      Object.assign(f, { stage: "coop", count: n, roosters: 0, layAt: s.hours + 24 });
      s.door.open = true;
      earnAch("chicks");
      earnAch("moved");
      toast(`${plural(n, "pullet")} moved into the coop.`);
      app.view.setView("coop");
      lesson("Every morning", `${CHECK_TIPS.count} ${FEED_TIPS.first}`, "daily");
    }
    s.chores.done = {};
    syncAndSave();
  },
  heat(d) {
    const f = app.s.flock;
    f.heat = clamp(f.heat + Number(d), 70, 100);
    syncAndSave();
  },
  async moveToCoop() {
    const s = app.s;
    const f = s.flock;
    const R = app.R;
    let note = "";
    let count = f.count;
    let roosters = 0;
    if (f.cockerels) {
      if (R.rooster.rule === "no" || R.practice) {
        count -= f.cockerels;
        note += `${plural(f.cockerels, "chick")} turned out to be ${f.cockerels === 1 ? "a rooster" : "roosters"}. ${R.practice ? "Practice rules" : R.name} ${R.practice ? "don't" : "doesn't"} allow roosters, so you found ${f.cockerels === 1 ? "it" : "them"} a farm home. `;
      } else {
        roosters = f.cockerels;
        note += `${plural(f.cockerels, "rooster")} in the flock. Roosters don't lay. `;
      }
    }
    const cap = R.cap == null ? GAME_CAP : R.cap;
    if (count > cap) {
      note += `That's more than the ${cap} hens you're allowed, so ${plural(count - cap, "bird")} went to a friend's farm. `;
      count = cap;
    }
    count = Math.max(1, count);
    await busy(async () => {
      Object.assign(f, { stage: "coop", count, roosters, layAt: s.hours + 36 });
      s.door.open = true;
      s.chores.done = {};
      earnAch("moved");
      app.view.sync(s);
      await app.view.setView("coop");
    });
    if (note) modal("Moving day", `<p>${esc(note)}</p>`);
    lesson("Every morning", `${CHECK_TIPS.count} ${FEED_TIPS.first}`, "daily");
  },
  async chore(id) {
    await doChore(id);
  },
  async nextDay() {
    const s = app.s;
    if (app.busy) return;
    const left = choresFor(s).filter((c) => !s.chores.done[c.id] && !(c.id === "eggs" && !s.eggs.nest));
    if (left.length && !confirmInline("nextDay", `${plural(left.length, "chore")} left today. Tap again to skip them.`)) return render();
    await busy(() => app.view.goHome());
    skipTo(nextMorning(s.hours), `Day ${dayOf(nextMorning(s.hours))}: good morning.`);
  },
  skip(h) {
    skipTo(Number(h));
  },
  async sellDozen() {
    const s = app.s;
    if (s.eggs.carton < 12) return;
    const first = !s.eggs.dozens;
    await busy(async () => {
      await app.view.sellEggs();
      const price = EGG_PRICE();
      s.eggs.carton -= 12;
      s.eggs.sold += 12;
      s.eggs.dozens += 1;
      earnMoney(price, "A dozen eggs");
      earnAch("sold");
      if (s.wallet.spent <= s.wallet.budget) earnAch("underBudget");
      toast(`Sold a dozen to the neighbors for ${money(price)}.`, "good");
    });
    if (first) {
      s.finished = true;
      save();
      endScreen();
    }
  },
  endScreen: () => endScreen(),
};

// Ask twice instead of window.confirm, which some embedded browsers block:
// the first tap arms the button and changes its label, a second tap within
// 8 seconds goes ahead.
function armed(key) {
  return app.armed && app.armed.key === key && Date.now() - app.armed.at < 8000;
}
function confirmInline(key, q) {
  if (armed(key)) {
    app.armed = null;
    return true;
  }
  app.armed = { key, at: Date.now() };
  toast(q, "warn");
  return false;
}

async function doChore(id) {
  const s = app.s;
  if (app.busy) return;
  const c = choresFor(s).find((x) => x.id === id);
  if (!c) return;
  const h = hourOf(s.hours);
  const after = {};
  if (id === "feed") {
    const cap = GEAR.feeder.cap[s.gear.feeder.cond];
    const add = Math.min(cap - s.levels.feeder, s.feed.layer);
    if (s.feed.layer <= 0) return toast("You're out of layer feed. Buy a bag in the Shop.", "bad");
    after.add = Math.round(add * 10) / 10;
    after.fill = (s.levels.feeder + after.add) / cap;
  }
  if (id === "water") after.fill = 1;
  if (id === "chickFeed" && s.feed.starter <= 0) return toast("You're out of chick starter. Buy a bag in the Shop.", "bad");
  if (id === "door") after.open = owns(s, "autoDoor") ? h >= 6 && h < 21 : !(h >= 18 || h < 5);
  await busy(() => app.view.doChore(id, s, after));
  // the chore counts now that the animation has finished
  if (id === "feed") {
    s.levels.feeder += after.add;
    s.feed.layer = Math.round((s.feed.layer - after.add) * 10) / 10;
    if (!s.seen.feeder) lesson("Feeders", FEED_TIPS.feeder, "feeder");
  } else if (id === "water") {
    s.levels.waterer = GEAR.waterer.cap[s.gear.waterer.cond];
    if (!s.seen.waterer) lesson("Waterers", `${FEED_TIPS.waterer} ${FEED_TIPS.stand}`, "waterer");
  } else if (id === "chickFeed") {
    s.feed.starter = Math.max(0, Math.round((s.feed.starter - Math.max(0.5, s.flock.count * 0.15)) * 10) / 10);
    s.levels.chickFeed = 1;
  } else if (id === "chickWater") {
    s.levels.chickWater = 1;
  } else if (id === "heat") {
    const v = verdict(s.flock.heat, s.flock.week);
    s.flock.heatLog[s.flock.week] = v;
    toast(SAY[v][0], SAY[v][1]);
    if (Object.values(s.flock.heatLog).filter((x) => x === "right").length >= 3) earnAch("heat");
  } else if (id === "pasty") {
    s.flock.pastyDone[s.flock.week] = true;
    earnAch("pasty");
    lesson("Pasty butt", PASTY_TIP, "pasty");
  } else if (id === "door") {
    if (owns(s, "autoDoor")) {
      s.door.auto = true;
      s.door.open = after.open;
      earnAch("lockup");
      toast("The automatic door is set: open at sunrise, closed after dusk.");
    } else {
      s.door.open = after.open;
      if (!after.open && (h >= 18 || h < 5)) earnAch("lockup");
      toast(after.open ? "Pop door open. Out they go." : "Pop door closed for the night.");
    }
  } else if (id === "eggs") {
    const n = s.eggs.nest;
    s.eggs.carton += n;
    s.eggs.total += n;
    s.eggs.nest = 0;
    if (n && !s.eggs.first) {
      s.eggs.first = dayOf(s.hours);
      earnAch("firstEgg");
      modal("Your first egg!", `<p>Your hens laid their first egg${n > 1 ? "s" : ""}. Collect every day so eggs stay clean and don't draw skunks and rats.</p>`);
    } else if (n) toast(`Collected ${plural(n, "egg")}.`);
    else toast("No eggs in the nest boxes yet.");
    if (s.eggs.total >= 12) earnAch("dozen");
  }
  s.chores.done[id] = true;
  syncAndSave();
}

async function busy(fn) {
  if (app.busy) return;
  app.busy = true;
  document.querySelectorAll("[data-busy]").forEach((b) => (b.disabled = true));
  try {
    await fn();
  } catch (err) {
    if (err !== undefined && typeof err !== "symbol") console.error(err);
  } finally {
    app.busy = false;
    render();
  }
}

function earnAch(id) {
  const a = earn(app.s, id);
  if (a) achToast(a);
}

function save() {
  store.save(app.s);
  render();
}
function syncAndSave() {
  app.view.sync(app.s);
  save();
}

/* ------------------------------------------------------------------ */
/* Toasts, lessons, modals, menu                                       */
/* ------------------------------------------------------------------ */

function toast(text, tone = "") {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = `ocs-toast ${tone}`;
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 5200);
}
function achToast(a) {
  const box = $("#toasts");
  const el = document.createElement("div");
  el.className = "ocs-toast ach";
  el.innerHTML = `<span class="i" aria-hidden="true">${a.icon}</span> <span>Achievement: <strong>${esc(a.name)}</strong></span>`;
  box.appendChild(el);
  setTimeout(() => el.remove(), 5200);
}

function lesson(title, text, key) {
  const s = app.s;
  if (key && s.seen[key]) return;
  if (key) s.seen[key] = true;
  modal(`Quick lesson: ${title}`, `<p>${esc(text)}</p>`);
}

let modalQueue = [];
function modal(title, html, { wide = false } = {}) {
  modalQueue.push({ title, html, wide });
  if (modalQueue.length === 1) showModal();
}
function showModal() {
  const m = modalQueue[0];
  if (!m) return;
  const el = $("#modal");
  el.classList.toggle("wide", m.wide);
  $("#modalTitle").textContent = m.title;
  $("#modalBody").innerHTML = m.html;
  el.hidden = false;
  $("#modalClose").focus();
}
function closeModal() {
  $("#modal").hidden = true;
  modalQueue.shift();
  if (modalQueue.length) showModal();
}

function menu() {
  const s = app.s;
  const le = s.settings.lowEnd;
  modal(
    "Menu",
    `<div class="ocs-menu">
      <section><h3>Achievements (${Object.keys(s.ach).length} of ${ACHIEVEMENTS.length})</h3><ul class="ocs-achs">${ACHIEVEMENTS.map((a) => `<li class="${s.ach[a.id] ? "on" : ""}"><span class="i" aria-hidden="true">${s.ach[a.id] ? a.icon : "🔒"}</span><span><strong>${esc(a.name)}</strong><br />${esc(a.text)}${s.ach[a.id] ? ` <em>Day ${s.ach[a.id]}</em>` : ""}</span></li>`).join("")}</ul></section>
      <section><h3>Performance</h3>
        <label class="ocs-field"><span>Low-end mode</span><select data-field="lowEnd"><option value="auto"${le == null ? " selected" : ""}>Automatic (${autoLowEnd() ? "on" : "off"} for this device)</option><option value="on"${le === true ? " selected" : ""}>On</option><option value="off"${le === false ? " selected" : ""}>Off</option></select></label>
        <p class="ocs-note">Low-end mode lowers the resolution, turns off shadows and draws fewer hens. Smoothing (antialiasing) changes the next time the page loads.</p>
        <label class="ocs-field"><span>View</span><select data-field="force2D"><option value="3d"${!s.settings.force2D ? " selected" : ""}>3D</option><option value="2d"${s.settings.force2D ? " selected" : ""}>2D (simplest)</option></select></label>
      </section>
      <section><h3>Save code</h3><p class="ocs-note">Your game saves in this browser. To move it to another device, copy this code and paste it there.</p>
        <textarea id="codeOut" readonly rows="3">${esc(store.exportCode(s))}</textarea>
        <div class="ocs-row">${btn("copyCode", "Copy code")}</div>
        <label class="ocs-field"><span>Load a code</span><textarea id="codeIn" rows="3" placeholder="OCS1..."></textarea></label>
        <div class="ocs-row">${btn("importCode", "Load this game")}</div>
      </section>
      ${s.finished ? `<section>${btn("endScreen", "Real-life shopping list")}</section>` : ""}
      <section><h3>Start over</h3>${btn("restart", "Start a new game", { cls: "danger" })}</section>
    </div>`,
    { wide: true }
  );
}

const MENU_ACTIONS = {
  copyCode() {
    const t = $("#codeOut");
    t.select();
    navigator.clipboard?.writeText(t.value).then(
      () => toast("Save code copied."),
      () => toast("Select the code and copy it.")
    );
  },
  importCode() {
    const next = store.importCode($("#codeIn").value);
    if (!next) return toast("That code didn't work. Check that you copied all of it.", "bad");
    app.s = next;
    app.lastTick = Date.now();
    refreshRules();
    closeModal();
    store.save(app.s);
    app.view.sync(app.s);
    render();
    toast("Game loaded.");
  },
  restart() {
    if (!armed("restart")) {
      app.armed = { key: "restart", at: Date.now() };
      const b = document.querySelector('[data-act="restart"]');
      if (b) b.textContent = "Tap again to erase this game";
      return;
    }
    store.clear();
    location.reload();
  },
};

/* ------------------------------------------------------------------ */
/* End of the slice                                                    */
/* ------------------------------------------------------------------ */

function endScreen() {
  const s = app.s;
  const R = app.R;
  const lines = [];
  const C = s.coop;
  if (C.source) {
    const src = COOP_SOURCES[C.source];
    lines.push({ name: `Coop: ${src.name.toLowerCase()} (${COOPS[C.size].label} ${C.run === "none" ? "and no run" : `with ${aOrAn(RUNS[C.run].label)} run`})`, price: C.cost, used: src.cond === "used", amazon: src.amazon });
  }
  Object.entries(s.gear).forEach(([id, g]) => lines.push({ name: GEAR[id].name, price: g.price, used: g.cond === "used", amazon: GEAR[id].amazon }));
  const birdBuy = s.ledger.find((l) => /^(A dozen fertile eggs|\d+ chicks?|\d+ pullets?)$/.test(l.label || ""));
  lines.push({ name: s.flock.source === "pullets" ? `${s.flock.count} point-of-lay pullets from a local farmer` : s.flock.source === "hatch" ? "A dozen fertile eggs from a local farm" : `${s.flock.count} chicks from a local farmer`, price: birdBuy ? -birdBuy.amount : null });
  const hens = Math.max(1, s.flock.count || s.coop.hens);
  lines.push({ name: `Layer feed: a 50 lb bag (${plural(hens, "hen")} eat about ${Math.round(0.25 * 30 * hens)} lb a month)`, price: SUPPLIES.layer.price() });
  if (s.flock.source !== "pullets") lines.push({ name: "Chick starter feed", price: SUPPLIES.starter.price() });
  const list = lines
    .map((l) => `<li><strong>${esc(l.name)}</strong>${l.price != null ? ` · ${money(l.price)} in the game` : ""}<br />${l.used ? `<span class="ocs-note">Used: look on Craigslist, Facebook Marketplace or a neighborhood website.</span>` : l.amazon ? amazonLink(l.amazon, "Shop new on Amazon") : ""}</li>`)
    .join("");
  const hasLinks = lines.some((l) => !l.used && l.amazon);
  const earned = ACHIEVEMENTS.filter((a) => s.ach[a.id]);
  modal(
    "You did it: your first dozen sold",
    `<p>${R.practice ? "In your practice yard" : `In ${esc(R.name)}`}, you ${permitOk(s) && s.permit.status === "approved" ? "got a permit, " : ""}built a coop, raised ${s.flock.source === "pullets" ? "pullets" : "chicks"} and sold your first dozen eggs by day ${dayOf(s.hours)}. You spent ${money(s.wallet.spent)} of your ${money(s.wallet.budget)} budget and earned ${money(s.wallet.earned)}.</p>
    <h3>Achievements</h3><p>${earned.map((a) => `${a.icon} ${esc(a.name)}`).join(" · ")}</p>
    <h3>Your real-life shopping list</h3><ul class="ocs-shoplist">${list}</ul><p class="ocs-note">${esc(PRICE_LABEL)}</p>${hasLinks ? DISCLOSURE_HTML : ""}
    ${R.lawPage ? `<p>${lawLink()}</p>` : ""}${disclaimer()}
    <p class="ocs-note">You can keep playing: the hens keep laying.</p>`,
    { wide: true }
  );
}

/* ------------------------------------------------------------------ */
/* Wiring                                                              */
/* ------------------------------------------------------------------ */

function wireUi() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    const arg = b.dataset.arg;
    if (b.matches("input[type=checkbox], input[type=radio]")) return; // handled on change
    if (act === "view") return app.view.setView(arg);
    if (act === "menu") return menu();
    if (act === "closeModal") return closeModal();
    if (MENU_ACTIONS[act]) return MENU_ACTIONS[act]();
    if (ACTIONS[act]) {
      if (act !== "endScreen" && !$("#modal").hidden && b.closest("#modal")) closeModal();
      ACTIONS[act](arg, b);
    }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches("input[type=checkbox][data-act]")) return ACTIONS[t.dataset.act]?.(t.dataset.arg, t);
    if (t.matches("input[type=radio][data-act]")) return ACTIONS[t.dataset.act]?.(t.dataset.arg, t);
    const f = t.dataset.field;
    if (!f) return;
    const s = app.s;
    if (f.startsWith("yard.")) {
      s.yard[f.slice(5)] = t.value;
      refreshRules();
      return save();
    }
    if (f === "coop.size") {
      s.coop.size = t.value;
      return syncAndSave();
    }
    if (f === "coop.run") {
      s.coop.run = t.value;
      return syncAndSave();
    }
    if (f === "lowEnd") {
      s.settings.lowEnd = t.value === "auto" ? null : t.value === "on";
      app.view.setLowEnd(lowEndOn());
      app.view.sync(s);
      store.save(s);
      return;
    }
    if (f === "force2D") {
      s.settings.force2D = t.value === "2d";
      store.save(s);
      location.reload();
    }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-form]");
    if (!f) return;
    e.preventDefault();
    if (f.dataset.form === "zip") ACTIONS.lookupZip($("#zipIn").value);
  });
  $("#modal").addEventListener("click", (e) => {
    if (e.target === $("#modal")) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !$("#modal").hidden) closeModal();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) store.save(app.s);
    else tick();
  });
  window.addEventListener("pagehide", () => store.save(app.s));
}

start();
