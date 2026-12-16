// Coop Lab: "Build your coop".
// Pick a flock size, a coop and run, and the parts you want. The 3D coop
// changes as you go, the Check tab says what works and what doesn't, and
// "Play a day" shows the parts doing their jobs. Parts live in
// builder-parts.js, so adding one is a single entry there. The "Your yard"
// tab (coop-yard.js) sets the coop in a yard drawn from your city's rules.

import { createLab, THREE, rand, mat, clockText, COLORS, makeTree } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeEgg, makeOutletPost, setWatererLevel } from "./models.js";
import { SETUP, PARTS, COOPS, RUNS, CLIMATES, RULES, nestsNeeded, setupChecks, gearSpots, costRange } from "./builder-parts.js";
import { initYard } from "./coop-yard.js";

const $ = (id) => document.getElementById(id);
const SPACING = 0.75; // 9 inches of roost per hen

/* ------------------------------------------------------------------ */
/* Choices, with the share link                                         */
/* ------------------------------------------------------------------ */

const CONTROLS = [...SETUP.map((c) => ({ ...c })), ...PARTS.map((p) => ({ key: p.key, name: p.name, ...p.control }))];
const HENS = CONTROLS.find((c) => c.key === "hens");
const HENS_MAX = HENS.max;
let yard = null;
HENS.note = () => {
  const cap = yard?.hensCap();
  if (cap == null) return "";
  return cap === 0 ? "Your city's rules don't allow hens on this lot." : `Your city allows up to ${cap} on this lot.`;
};

function readHash() {
  const params = new URLSearchParams(location.hash.slice(1));
  CONTROLS.forEach((c) => {
    if (!params.has(c.key)) return;
    const raw = params.get(c.key);
    if (c.type === "slider") {
      const n = Number(raw);
      if (Number.isFinite(n)) c.value = Math.min(c.max, Math.max(c.min, Math.round(n)));
    } else if (c.type === "toggle") {
      c.value = raw === "1" || raw === "yes";
    } else if (c.type === "choice" && c.options.some((o) => String(o.value) === raw)) {
      c.value = raw;
    }
  });
}

function writeHash() {
  const params = new URLSearchParams();
  yard?.writeParams(params);
  CONTROLS.forEach((c) => {
    const v = lab.values[c.key];
    params.set(c.key, c.type === "toggle" ? (v ? "1" : "0") : String(v));
  });
  const url = `${location.pathname}${location.search}#${params}`;
  try {
    history.replaceState(null, "", url);
  } catch (err) {
    /* some previews don't allow it */
  }
}

// read before the first build rewrites the address
const START_PARAMS = new URLSearchParams(location.hash.slice(1));
readHash();

/* ------------------------------------------------------------------ */
/* Scene                                                                */
/* ------------------------------------------------------------------ */

const lab = createLab({
  env: "yard",
  hour: 13,
  clock: false,
  trees: [],
  view: { target: [2.5, 2.6, 0], radius: 27, theta: 0.55, phi: 1.06, minRadius: 5 },
});
const { scene } = lab;

// the usual trees around the coop, hidden while a yard is drawn
const trees = new THREE.Group();
[[-16, -14, 1.3], [16, -16, 1.1], [-22, 6, 1.2], [21, 9, 1.0], [2, -22, 1.4], [-6, 20, 0.9]].forEach(([x, z, s]) => trees.add(makeTree(x, z, s)));
scene.add(trees);
const VIEW0 = { maxRadius: lab.maxRadius, panLimit: lab.panLimit, far: lab.camera.far, fog: scene.fog ? [scene.fog.near, scene.fog.far] : null };

const state = { built: [], coop: null, run: null, ctx: null, hens: [], eggs: [], playing: false, cutaway: true, bounds: null };

lab.stamp = () => (state.playing ? clockText(lab.state.hour) : "");
lab.onHour = (h) => {
  if (state.playing) lab.hudLeft(clockText(h));
};

function idleHud() {
  const v = lab.values;
  lab.hudLeft(`${v.hens} hen${v.hens === 1 ? "" : "s"} · ${COOPS[v.coop].label} coop`);
}

function setSnow(on) {
  lab.ground.material = on ? mat(0xeef1f0) : mat(COLORS.grass);
}

function clearBuilt() {
  state.built.forEach((o) => scene.remove(o));
  state.built = [];
  Object.keys(lab.partObjects).forEach((k) => delete lab.partObjects[k]);
  lab.clearSelection();
}

function makeContext() {
  const v = { ...lab.values };
  const ctx = {
    v,
    lab,
    objects: {},
    scene: {
      add(o) {
        scene.add(o);
        state.built.push(o);
      },
    },
  };
  return ctx;
}

function build() {
  clearBuilt();
  const ctx = makeContext();
  const v = ctx.v;
  const c = COOPS[v.coop];
  const r = RUNS[v.run];

  const coop = makeCoop({ w: c.w, d: c.d, h: c.h, floorY: 2, x: -c.w / 2, z: 0, roosts: c.bars, window: true });
  ctx.scene.add(coop.group);
  coop.group.updateMatrixWorld(true);
  ctx.coop = coop;
  state.coop = coop;

  state.run = null;
  if (r.l) {
    const gap = Math.min(c.d, r.d) / 2;
    const run = makeRun({ x0: 0, x1: r.l, z0: -r.d / 2, z1: r.d / 2, h: 6, gapLeft: [-gap, gap] });
    ctx.scene.add(run.group);
    state.run = run;
    lab.tag(run.floor, "run");
    state.bounds = run.bounds;
  } else {
    state.bounds = { x0: 1.2, x1: 13, z0: -7, z1: 7, y: 0 };
  }
  ctx.run = state.run;
  ctx.spots = gearSpots(ctx);

  // structural parts that are always there
  lab.tag(coop.parts.walls, "coop");
  lab.tag(coop.parts.roost, "roost");
  lab.tag(coop.parts.vents, "vents");

  // the parts people pick
  ctx.powerParts = [];
  PARTS.forEach((p) => {
    const obj = p.place(ctx);
    if (obj) lab.tag(obj, p.key);
    if (p.power?.(ctx)) ctx.powerParts.push(p.name.toLowerCase());
  });
  ctx.needsPower = ctx.powerParts.length > 0;
  if (ctx.needsPower) {
    const post = makeOutletPost(new THREE.Vector3(2.2, 2.0, 1.5));
    post.position.set(-c.w - 1.6, 0, -c.d / 2 - 1.6);
    ctx.scene.add(post);
    lab.tag(post, "power");
  }

  coop.setCutaway(state.cutaway);
  coop.setDoor(true);
  state.ctx = ctx;
  updateYard();
  clearEggs();
  showChecks();
  showCost();
  showNumbers();
  idleHud();
  writeHash();
}

function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  const b = state.bounds;
  for (let i = 0; i < lab.values.hens; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(rand(b.x0, b.x1), 0, rand(b.z0, b.z1));
    h.rotation.y = rand(0, 6);
    scene.add(h);
    wanderIn(h, b);
    state.hens.push(h);
  }
}

function rewander() {
  const b = state.bounds;
  state.hens.forEach((h) => {
    const u = h.userData;
    u.lie = 0;
    u.fluff = 0;
    h.position.set(rand(b.x0, b.x1), 0, rand(b.z0, b.z1));
    wanderIn(h, b);
  });
}

function clearEggs() {
  state.eggs.forEach((e) => e.parent && e.parent.remove(e));
  state.eggs = [];
}

lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, state.bounds)));

/* ------------------------------------------------------------------ */
/* Panel: Check, Cost, numbers                                          */
/* ------------------------------------------------------------------ */

function allChecks() {
  const ctx = state.ctx;
  return [...(yard ? yard.checks(ctx.v) : []), ...setupChecks(ctx), ...PARTS.flatMap((p) => p.check(ctx))];
}

/* ------------------------------------------------------------------ */
/* Your yard                                                            */
/* ------------------------------------------------------------------ */

// The ground the coop, run and power post cover, in feet.
function footprint() {
  const v = lab.values;
  const c = COOPS[v.coop];
  const r = RUNS[v.run];
  const half = Math.max(c.d, r.l ? r.d : 0) / 2 + 0.5;
  return { x0: -c.w - (state.ctx?.needsPower ? 2.5 : 0.5), x1: r.l ? r.l + 0.5 : 3, z0: -half, z1: half };
}

function updateYard() {
  if (!yard) return;
  yard.update(footprint());
  const on = yard.active;
  trees.visible = !on;
  const v = on ? yard.lotView() : null;
  const extent = v ? v.extent : 0;
  lab.maxRadius = v ? Math.max(VIEW0.maxRadius, v.radius * 1.6) : VIEW0.maxRadius;
  lab.panLimit = v ? Math.max(VIEW0.panLimit, extent) : VIEW0.panLimit;
  lab.camera.far = v ? Math.max(VIEW0.far, extent * 4) : VIEW0.far;
  lab.camera.updateProjectionMatrix();
  lab.ground.scale.setScalar(v ? Math.max(1, (extent * 1.6) / 90) : 1);
  if (scene.fog && VIEW0.fog) {
    scene.fog.near = v ? Math.max(VIEW0.fog[0], extent * 1.1) : VIEW0.fog[0];
    scene.fog.far = v ? Math.max(VIEW0.fog[1], extent * 2.6) : VIEW0.fog[1];
  }
  $("yardViewBtn").hidden = !on;
}

function yardView() {
  const v = yard?.lotView();
  if (v) lab.flyTo(v);
}

// Keep the hen slider inside the local limit.
function applyHenCap() {
  const cap = yard?.hensCap();
  const max = cap != null && cap >= 1 && cap < HENS_MAX ? cap : HENS_MAX;
  HENS.max = max;
  const input = document.querySelector('[data-ctl="hens"] input');
  if (input) input.max = String(max);
  if (lab.values.hens > max) lab.set("hens", max, false);
  else lab.set("hens", lab.values.hens, false);
}

function showChecks() {
  const list = allChecks();
  const bad = list.filter((c) => c.tone === "bad").length;
  const warn = list.filter((c) => c.tone === "warn").length;
  const summary = $("checkSummary");
  if (!bad && !warn) summary.textContent = "Looks ready for your flock.";
  else {
    const parts = [];
    if (bad) parts.push(`${bad} thing${bad === 1 ? "" : "s"} to fix`);
    if (warn) parts.push(`${warn} to think about`);
    summary.textContent = parts.join(", ") + ".";
  }
  summary.className = `lab-check-summary${bad ? " is-bad" : warn ? " is-warn" : " is-good"}`;
  const ul = $("checkList");
  ul.innerHTML = "";
  const order = { bad: 0, warn: 1, "": 2, good: 3 };
  [...list]
    .sort((a, b) => order[a.tone] - order[b.tone])
    .forEach((c) => {
      const li = document.createElement("li");
      if (c.tone) li.className = `is-${c.tone}`;
      const strong = document.createElement("strong");
      strong.textContent = c.title;
      const span = document.createElement("span");
      span.textContent = c.text;
      li.append(strong, span);
      ul.append(li);
    });
  $("checkCount").textContent = bad ? `${bad} to fix` : warn ? `${warn} to think about` : "All good";
}

const money = (n) => `$${(Math.round(n / 10) * 10).toLocaleString("en-US")}`;
const rangeText = (r) => (r[0] === r[1] ? money(r[0]) : `${money(r[0])} to ${money(r[1])}`);

function showCost() {
  const ctx = state.ctx;
  const v = ctx.v;
  const lines = [];
  const base = costRange("coopBase");
  const per = costRange("coopPerBird");
  if (base && per) {
    lines.push({ label: "Coop and run", range: [base[0] + per[0] * v.hens, base[1] + per[1] * v.hens], note: `Used or DIY at the low end, a heavier-duty build at the high end, sized for ${v.hens} hen${v.hens === 1 ? "" : "s"}.` });
  }
  const proof = costRange("predatorProofing");
  if (proof) lines.push({ label: "Hardware cloth and latches", range: proof, note: "1/2-inch hardware cloth on every opening, and latches a raccoon can't open." });
  PARTS.forEach((p) => {
    const c = p.cost?.(ctx);
    if (!c) return;
    (Array.isArray(c) ? c : [c]).forEach((line) => lines.push({ label: line.label ?? p.name, range: line.range ?? null, note: line.note }));
  });
  const ul = $("costList");
  ul.innerHTML = "";
  let lo = 0;
  let hi = 0;
  lines.forEach((l) => {
    const li = document.createElement("li");
    const top = document.createElement("div");
    const name = document.createElement("strong");
    name.textContent = l.label;
    const amt = document.createElement("b");
    amt.textContent = l.range ? rangeText(l.range) : "Not estimated";
    if (!l.range) amt.className = "is-muted";
    top.append(name, amt);
    li.append(top);
    if (l.note) {
      const n = document.createElement("span");
      n.textContent = l.note;
      li.append(n);
    }
    ul.append(li);
    if (l.range) {
      lo += l.range[0];
      hi += l.range[1];
    }
  });
  $("costTotal").textContent = rangeText([lo, hi]);
  const label = window.COST_ASSUMPTIONS?.label;
  if (label) $("costLabel").textContent = label;
}

function showNumbers() {
  const v = lab.values;
  const c = COOPS[v.coop];
  const r = RUNS[v.run];
  const coopFt = (c.w * c.d) / v.hens;
  const roostIn = (c.bars.reduce((s, b) => s + b.len, 0) * 12) / v.hens;
  const need = nestsNeeded(v.hens);
  const have = state.ctx?.placedNests ?? v.nests;
  lab.readout([
    { label: "Coop per hen", value: `${coopFt.toFixed(1)} sq ft`, tone: coopFt < RULES.coopSqFtPerHen ? "bad" : "good" },
    { label: "Run per hen", value: r.l ? `${((r.l * r.d) / v.hens).toFixed(1)} sq ft` : "No run", tone: r.l ? ((r.l * r.d) / v.hens < RULES.runSqFtPerHen ? "bad" : "good") : "" },
    { label: "Roost per hen", value: `${Math.floor(roostIn)} in`, tone: roostIn < RULES.roostInPerHen ? "bad" : "good" },
    { label: "Nest boxes", value: `${have} of ${need}`, tone: have < need ? "bad" : "good" },
  ]);
}

/* ------------------------------------------------------------------ */
/* Play a day                                                           */
/* ------------------------------------------------------------------ */

function sleepSpots() {
  const coop = state.coop;
  const gx = coop.group.position.x;
  const spots = [];
  coop.roosts.forEach((r) => {
    const n = Math.floor(r.len / SPACING);
    const pad = (r.len - n * SPACING) / 2 + SPACING / 2;
    for (let i = 0; i < n; i++) spots.push({ kind: "roost", p: new THREE.Vector3(gx + r.x0 + pad + i * SPACING, r.y - 0.02, r.z - 0.1) });
  });
  coop.nestSlots.forEach((s) => spots.push({ kind: "nest", p: new THREE.Vector3(gx + s.x, s.y - 0.05, s.z) }));
  const o = coop.o;
  for (let i = 0; i < 40; i++) {
    const col = i % 5;
    const row = Math.floor(i / 5);
    spots.push({ kind: "floor", p: new THREE.Vector3(gx - o.w / 2 + 0.6 + col * 0.8, o.floorY + 0.12, o.d / 2 - 0.6 - (row % 4) * 0.8) });
  }
  return spots;
}

function doorPath() {
  const coop = state.coop;
  const gx = coop.group.position.x;
  const P = coop.parts;
  return {
    top: P.rampTop.clone().add(new THREE.Vector3(gx, 0, 0)),
    bottom: P.rampBottom.clone().add(new THREE.Vector3(gx, 0, 0)),
    inside: new THREE.Vector3(gx + coop.o.w / 2 - 0.7, coop.o.floorY + 0.1, 0),
  };
}

function putHensToBed() {
  const spots = sleepSpots();
  state.hens.forEach((h, i) => {
    const s = spots[i];
    const u = h.userData;
    h.position.copy(s.p);
    h.rotation.y = s.kind === "floor" ? rand(0, 6) : 0;
    u.mode = s.kind === "roost" ? "roost" : "idle";
    u.lie = s.kind === "roost" ? 0 : 0.5;
    u.fluff = 0.4;
  });
}

async function hensOut() {
  const { top, bottom, inside } = doorPath();
  const b = state.bounds;
  await Promise.all(
    state.hens.map(async (h, i) => {
      await lab.wait(i * 0.25);
      const u = h.userData;
      u.mode = "walk";
      u.fluff = 0;
      u.lie = 0;
      await lab.moveTo(h, [inside, top, bottom], 2.8);
      await lab.moveTo(h, [new THREE.Vector3(rand(b.x0, b.x1), 0, rand(b.z0, b.z1))], 2.6);
      wanderIn(h, b);
    })
  );
}

async function hensIn() {
  const { top, bottom, inside } = doorPath();
  const spots = sleepSpots();
  const order = [...state.hens].sort((a, b) => a.position.distanceTo(bottom) - b.position.distanceTo(bottom));
  const kinds = await Promise.all(
    order.map(async (h, i) => {
      const s = spots[i];
      const u = h.userData;
      u.mode = "walk";
      await lab.wait(i * 0.3);
      await lab.moveTo(h, [bottom, top, inside], 2.8);
      await lab.moveTo(h, [s.p], 3.2);
      u.mode = s.kind === "roost" ? "roost" : "idle";
      h.rotation.y = s.kind === "floor" ? rand(0, 6) : 0;
      u.fluff = 0.4;
      if (s.kind !== "roost") u.lie = 0.5;
      return s.kind;
    })
  );
  return kinds;
}

function layEggs(count) {
  const coop = state.coop;
  const slots = coop.nestSlots;
  const eggColors = [0xd9a777, 0xf2ece0, 0xc98a55];
  for (let i = 0; i < count; i++) {
    const e = makeEgg(slots.length ? eggColors[i % 3] : 0x8a6a45);
    e.rotation.z = Math.PI / 2;
    e.rotation.y = rand(0, 3);
    if (slots.length) {
      // most eggs end up in the favorite box
      const s = slots[i < Math.ceil(count * 0.6) ? 0 : i % slots.length];
      const k = state.eggs.filter((x) => x.parent === s.group).length;
      e.position.set(s.x - 0.25 + (k % 4) * 0.15, s.y + 0.03, s.z - 0.15 + Math.floor(k / 4) * 0.15);
      s.group.add(e);
    } else {
      const o = coop.o;
      e.position.set(o.w / 2 - 0.6 - rand(0, 1.4), o.floorY + 0.15, o.d / 2 - 0.5 - rand(0, 0.6));
      coop.group.add(e);
    }
    state.eggs.push(e);
  }
}

function setWaterState(frozen, heated) {
  const w = state.ctx.objects.waterer;
  if (w) {
    w.userData.ice.material.opacity = frozen ? 0.92 : 0;
    w.userData.water.visible = !frozen;
  }
  const base = state.ctx.objects.heatedBase;
  if (base) base.userData.glow.material.emissiveIntensity = heated ? 1.4 : 0;
}

const partDay = (key) => PARTS.find((p) => p.key === key)?.day ?? {};

async function playDay(season) {
  const ctx = state.ctx;
  const v = ctx.v;
  const climate = CLIMATES[v.climate];
  const winter = season === "winter";
  const cold = winter && climate.freezes;
  const coop = state.coop;
  const rise = winter ? 7.25 : 5.5;
  const set = winter ? 16.5 : 20.5;
  const light = partDay("light");
  const heat = partDay("heater");

  state.playing = true;
  lab.sunrise = rise;
  lab.sunset = set;
  setSnow(cold);
  clearEggs();
  lab.clearLog();
  lab.hudRight("");
  if (ctx.objects.waterer) setWatererLevel(ctx.objects.waterer, 1);
  setWaterState(false, false);
  coop.setDoor(false);
  putHensToBed();
  lab.setCutaway(true);
  const gx = coop.group.position.x;
  lab.flyTo({ target: [gx + 1.5, 3, 0], radius: 18, theta: 0.42, phi: 1.1 });

  const start = winter ? 2 : 4;
  lab.setHour(start);
  const where = winter ? (climate.freezes ? "a cold winter day" : "a mild winter day") : "a summer day";
  lab.log(`Playing ${where}: sunrise ${clockText(rise)}, sunset ${clockText(set)}.`, "", "");
  const issues = [];

  // night: heat
  if (v.heater) {
    heat.heat?.(ctx, cold);
    if (cold) lab.log("The panel heater takes the edge off overnight.", climate.harsh ? "" : "");
    else lab.log("The heater runs on a night that didn't need it.", "bad");
  }
  if (cold && v.water === "fount") {
    setWaterState(true, false);
    lab.log("The fount froze solid overnight.", "bad");
    issues.push("water");
  } else if (cold && v.water === "heated") {
    setWaterState(false, true);
  }

  // early morning: the timer light
  const lightAt = set - RULES.lightHours;
  if (v.light) {
    if (lightAt < rise - 0.25) {
      await lab.clockTo(Math.max(start + 0.2, lightAt), 1.4);
      light.lightOn?.(ctx, true);
      lab.log(`The timer light comes on, so the hens get about ${RULES.lightHours} hours of light today.`, "good");
    } else {
      lab.log("Summer days are long enough, so the timer leaves the light off.", "");
    }
  }

  await lab.clockTo(rise, 2.2);
  lab.setHour(rise);
  light.lightOn?.(ctx, false);
  heat.heat?.(ctx, false);

  // morning: the door
  if (v.door) {
    coop.setDoor(true);
    lab.log("Sunrise. The automatic door slides up on its own.", "good");
  } else {
    const youOpen = Math.max(rise + 0.3, 7);
    await lab.clockTo(youOpen, 1.2);
    coop.setDoor(true);
    lab.log(youOpen - rise > 1 ? "You open the door by hand. The hens have been waiting since sunrise." : "You open the door by hand.", "");
  }
  lab.resetView();
  await hensOut();

  // mid-morning: water, feed, eggs
  await lab.clockTo(winter ? 10.5 : 10, 2);
  const pints = v.hens * RULES.waterPintsPerHen * (winter ? 1 : 2);
  if (v.water === "none") {
    lab.log("No waterer. The hens are looking for a drink.", "bad");
    issues.push("water");
  } else if (cold && v.water === "fount") {
    lab.log("The water is still ice. You'd need to swap in fresh water twice a day.", "bad");
  } else {
    if (cold) lab.log("Below freezing, but the heated base keeps the water open.", "good");
    if (ctx.objects.waterer) setWatererLevel(ctx.objects.waterer, 0.55);
  }
  if (v.feed === "none") {
    lab.log("No feeder, so feed goes on the ground, where it gets wet and draws rats.", "bad");
    issues.push("feed");
  }

  const rate = winter ? (v.light ? 0.55 : 0.3) : 0.75;
  const eggs = Math.max(state.hens.length ? 1 : 0, Math.round(v.hens * rate));
  layEggs(eggs);
  if (!coop.nestSlots.length) {
    lab.log(`${eggs} egg${eggs === 1 ? "" : "s"} today, all on the floor. Hens need a nest box.`, "bad");
    issues.push("nests");
  } else {
    const need = nestsNeeded(v.hens);
    lab.log(
      `About ${eggs} egg${eggs === 1 ? "" : "s"} today${winter && !v.light ? ", fewer in the short winter days" : ""}. Most are in the favorite box${coop.nestSlots.length < need ? ", and a few hens waited in line" : ""}.`,
      coop.nestSlots.length < need ? "bad" : "good"
    );
  }

  // afternoon
  await lab.clockTo(set - 0.4, 3);
  if (v.water !== "none" && !(cold && v.water === "fount") && ctx.objects.waterer) {
    setWatererLevel(ctx.objects.waterer, 0.2);
    const amount = pints >= 8 ? `${Math.round(pints / 4) / 2} gallons` : `${pints} pints`;
    lab.log(winter ? `They drank about ${amount} today.` : `They drank about ${amount} in the heat, about twice what they need on a mild day.`);
  }

  // dusk: everyone goes in on their own
  lab.flyTo({ target: [gx + 1.5, 3, 0], radius: 17, theta: 0.42, phi: 1.1 });
  const clock = lab.clockTo(set + 0.5, 4 + state.hens.length * 0.3);
  const kinds = await hensIn();
  await clock;
  const off = kinds.filter((k) => k !== "roost").length;
  if (off) {
    lab.log(`${off} hen${off === 1 ? "" : "s"} found no room on the roost.`, "bad");
    issues.push("roost");
  } else {
    lab.log("Dusk. The hens head in and line up on the roost.", "good");
  }

  // night: the door
  if (v.door) {
    coop.setDoor(false);
    lab.log("The automatic door closes behind them.", "good");
  } else {
    await lab.clockTo(set + 1.5, 1.4);
    coop.setDoor(false);
    lab.log("You walk out and close the door. Miss a night and that open door is how predators get in.", "");
  }
  if (v.heater && cold) heat.heat?.(ctx, true);
  if (v.light && winter) lab.log("The light stays off at dusk, so the hens settle in on their own.", "");
  await lab.clockTo(set + 3, 1.6);

  if (issues.length) lab.toast("A few things went wrong today. The Check tab says how to fix them.", "bad", 5);
  else lab.toast("A good day. Every part did its job.", "good", 4);
  state.playing = false;
  state.afterPlay = true;
  await lab.wait(1.6);
}

/* ------------------------------------------------------------------ */
/* Start                                                                */
/* ------------------------------------------------------------------ */

function resetScene() {
  state.playing = false;
  state.afterPlay = false;
  lab.sunrise = 6.4;
  lab.sunset = 20.1;
  setSnow(false);
  build();
  rewander();
  lab.setHour(13);
  idleHud();
}

const STRUCT_PARTS = [
  { key: "coop", name: "Coop", text: () => `Walls and a roof that keep hens dry and out of the wind. Plan on about 4 sq ft of floor per hen. Yours is ${COOPS[lab.values.coop].label}.` },
  { key: "roost", name: "Roost bars", text: () => "Where hens sleep. Give each hen 8 to 10 inches, set higher than the nest boxes. The bars come with the coop size you pick." },
  { key: "vents", name: "Vents", text: () => "Openings up high, covered in 1/2-inch hardware cloth. Damp air leaves without a draft on sleeping hens. Every coop here has them." },
  { key: "run", name: "Run", text: () => (RUNS[lab.values.run].l ? `A fenced, wire-roofed yard. Plan on about 10 sq ft per hen. Yours is ${RUNS[lab.values.run].label}.` : "No run picked. A covered run keeps hens safe from hawks and dogs while you're away.") },
];

yard = initYard({
  lab,
  onChange: (why) => {
    const before = lab.values.hens;
    applyHenCap();
    build();
    if (lab.values.hens !== before) buildHens();
    if (why === "rules" && yard.active) {
      yardView();
      $("yardTip").hidden = false;
    }
  },
});

lab.start({
  steps: [],
  parts: [
    ...STRUCT_PARTS,
    ...PARTS.map((p) => ({ key: p.key, name: p.name, text: () => p.text(state.ctx) })),
    {
      key: "power",
      name: "Power",
      text: () =>
        state.ctx?.needsPower
          ? "An outdoor-rated, GFCI-protected outlet near the coop. Some cities don't allow coops powered by extension cords, so check yours."
          : "Nothing you've picked needs power yet. A light, a heater or a heated water base would.",
    },
  ],
  controls: CONTROLS,
  actions: [
    { id: "winterBtn", label: "Play a winter day", run: () => playDay("winter") },
    { id: "summerBtn", label: "Play a summer day", run: () => playDay("summer") },
  ],
  reset: () => resetScene(),
  onControl: (key) => {
    if (state.afterPlay) {
      // back to an ordinary afternoon before showing the change
      state.afterPlay = false;
      resetScene();
    } else build();
    if (key === "hens" || key === "run") buildHens();
  },
  cutaway: (on) => {
    state.cutaway = on;
    state.coop?.setCutaway(on);
  },
  cutawayLabel: "Cutaway",
});

// section headings in the Build tab
[
  ["hens", "Flock and coop"],
  ["nests", "Parts"],
].forEach(([key, text]) => {
  const li = document.querySelector(`[data-ctl="${key}"]`);
  if (!li) return;
  const h = document.createElement("li");
  h.className = "lab-ctl-head";
  h.setAttribute("aria-hidden", "true");
  h.textContent = text;
  li.before(h);
});

$("yardViewBtn").addEventListener("click", yardView);

build();
buildHens();
lab.setCutaway(true);
idleHud();

// a shared link can carry a ZIP and yard answers
yard.readParams(START_PARAMS);

// share link
$("shareBtn").addEventListener("click", async () => {
  writeHash();
  const status = $("shareStatus");
  try {
    await navigator.clipboard.writeText(location.href);
    status.textContent = "Link copied. Anyone who opens it sees this coop.";
  } catch (err) {
    status.textContent = "Copy the address in your browser's address bar to share this coop.";
  }
});
