// Coop Lab lesson: "A week of feed and water".
// Pick a flock, a feeder and a waterer, then play a week and see what runs out first.

import { createLab, THREE, rand, clamp, cyl, clockText } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeFeeder, setFeederLevel, makeWaterer, setWatererLevel } from "./models.js";

let today = 0;
const lab = createLab({
  env: "yard",
  hour: 10,
  clockFormat: (h) => `Day ${today} · ${clockText(h)}`,
  view: { target: [2.5, 1.4, 0.5], radius: 17, theta: 0.42, phi: 1.1, minRadius: 3 },
});
const { scene } = lab;

const CX = -4;
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.5 }, { y: 2.6, z: -0.6 }], nests: { count: 3, y: 0.5 } });
scene.add(coop.group);
const run = makeRun({ x0: -1, x1: 11, z0: -4.5, z1: 4.5, h: 6, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const bounds = run.bounds;

const FEEDERS = { 5: 0.8, 10: 1, 20: 1.3 };
const WATERERS = { 1: 0.7, 3: 1, 5: 1.18, 7: 1.32 };
const feeder = makeFeeder();
feeder.position.set(4, 0, -1.6);
scene.add(feeder);
const chain = cyl(0.025, 0.025, 1, 0x8a8f96, 0, 0, 0, 6);
scene.add(chain);
const waterer = makeWaterer();
waterer.position.set(7.5, 0, 1.6);
scene.add(waterer);
const stand = cyl(0.5, 0.55, 0.5, 0x9b8f7a, 7.5, 0.25, 1.6, 16);
scene.add(stand);
const spillGroup = new THREE.Group();
scene.add(spillGroup);

lab.tag(feeder, "feeder");
lab.tag(waterer, "waterer");
lab.tag(stand, "stand");

const WEATHER = {
  mild: { name: "Mild", feed: 0.25, water: 0.125, hour: [6, 20] },
  hot: { name: "Hot", feed: 0.2, water: 0.25, hour: [5.6, 20.6] },
  cold: { name: "Cold", feed: 0.3, water: 0.11, hour: [7.2, 16.8] },
};

function placeGear() {
  const fs = FEEDERS[lab.values.feeder];
  feeder.scale.setScalar(fs);
  const hung = lab.values.hang;
  const y = hung ? 0.55 : 0;
  feeder.position.y = y;
  chain.visible = hung;
  const top = y + 1.7 * fs;
  chain.scale.y = 6 - top;
  chain.position.set(feeder.position.x, top + (6 - top) / 2, feeder.position.z);
  const ws = WATERERS[lab.values.waterer];
  waterer.scale.setScalar(ws);
  waterer.position.y = 0.5;
}

/* ----- hens ----- */
const state = { hens: [], feed: 1, water: 1, playing: false };
function buildHens() {
  state.hens.forEach((h) => h.parent && h.parent.remove(h));
  state.hens = [];
  for (let i = 0; i < lab.values.hens; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(rand(bounds.x0, bounds.x1), 0, rand(bounds.z0, bounds.z1));
    scene.add(h);
    wanderIn(h, bounds);
    state.hens.push(h);
  }
}
lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, bounds)));

async function visit(h, target, r) {
  const u = h.userData;
  if (u.mode === "walk" || u.mode === "roost") return;
  u.mode = "walk";
  const a = rand(0, Math.PI * 2);
  const spot = new THREE.Vector3(target.position.x + Math.cos(a) * r, 0, target.position.z + Math.sin(a) * r);
  try {
    await lab.moveTo(h, [spot], 2.6);
    h.rotation.y = Math.atan2(target.position.x - h.position.x, target.position.z - h.position.z);
    u.mode = "idle";
    u.pause = 0.8;
    await lab.wait(0.5);
  } finally {
    if (u.mode !== "roost") wanderIn(h, bounds);
  }
}

function spill(n) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.03, 4, 3), new THREE.MeshStandardMaterial({ color: 0xc9a35a }));
    const a = rand(0, Math.PI * 2);
    const r = rand(0.7, 1.6);
    m.position.set(feeder.position.x + Math.cos(a) * r, 0.02, feeder.position.z + Math.sin(a) * r);
    spillGroup.add(m);
  }
}

/* ----- the numbers ----- */
function rates() {
  const w = WEATHER[lab.values.weather];
  const n = lab.values.hens;
  const waste = lab.values.hang ? 1 : 1.3;
  return { feed: n * w.feed * waste, water: n * w.water, waste };
}
const days = (cap, perDay) => cap / perDay;
const daysText = (d) => (d >= 7 ? "All week" : `${d.toFixed(1)} days`);
function show(extra = []) {
  const r = rates();
  const fd = days(Number(lab.values.feeder), r.feed);
  const wd = days(Number(lab.values.waterer), r.water);
  lab.readout([
    { label: "Feed a day", value: `${r.feed.toFixed(1)} lb${r.waste > 1 ? " (some spilled)" : ""}` },
    { label: "Feeder lasts", value: daysText(fd), tone: fd < 7 ? "bad" : "good" },
    { label: "Water a day", value: `${(r.water * 8).toFixed(1)} pints` },
    { label: "Waterer lasts", value: daysText(wd), tone: wd < 7 ? "bad" : "good" },
    { label: "A 50 lb bag lasts", value: `About ${Math.round(50 / r.feed)} days` },
    ...extra,
  ]);
}

/* ----- playing a week ----- */
async function playWeek() {
  lab.resetView();
  lab.clearLog();
  spillGroup.clear();
  state.playing = true;
  const w = WEATHER[lab.values.weather];
  const r = rates();
  const capF = Number(lab.values.feeder);
  const capW = Number(lab.values.waterer);
  let feed = capF;
  let water = capW;
  let feedOut = 0;
  let waterOut = 0;
  setFeederLevel(feeder, 1);
  setWatererLevel(waterer, 1);
  lab.log(`${lab.values.hens} hens, ${w.name.toLowerCase()} weather. Feeder and waterer filled on day 0.`);
  today = 0;
  try {
    for (let day = 1; day <= 7; day++) {
      today = day;
      state.hens.forEach((h) => {
        if (h.userData.mode === "roost") {
          h.position.set(rand(bounds.x0, bounds.x0 + 2), 0, rand(-1, 1));
          h.rotation.set(0, 0, 0);
          h.userData.mode = "idle";
          wanderIn(h, bounds);
        }
      });
      let lastVisit = 0;
      await lab.tween(1.3, (k, lin) => {
        lab.setHour(w.hour[0] + lin * (w.hour[1] - w.hour[0]));
        const f0 = feed - r.feed * lin;
        const w0 = water - r.water * lin;
        setFeederLevel(feeder, f0 / capF);
        setWatererLevel(waterer, w0 / capW);
        if (lin - lastVisit > 0.12 && state.hens.length) {
          lastVisit = lin;
          const h = state.hens[Math.floor(rand(0, state.hens.length))];
          if (f0 > 0 && Math.random() < 0.55) visit(h, feeder, 1.05 * feeder.scale.x).catch(() => {});
          else if (w0 > 0) visit(h, waterer, 0.95 * waterer.scale.x).catch(() => {});
        }
      });
      feed = Math.max(0, feed - r.feed);
      water = Math.max(0, water - r.water);
      if (r.waste > 1) spill(Math.round(lab.values.hens * 1.5));
      if (!waterOut && water <= 0) {
        waterOut = day;
        lab.log(`The waterer is empty. Hens can't go long without water.`, "bad");
      }
      if (!feedOut && feed <= 0) {
        feedOut = day;
        lab.log(`The feeder is empty.`, "bad");
      }
      lab.hudRight(`Feed ${Math.round((feed / capF) * 100)}% · Water ${Math.round((water / capW) * 100)}%`);
      // night: everyone into the coop
      lab.setHour(22);
      state.hens.forEach((h, i) => {
        const bar = coop.roosts[i % coop.roosts.length];
        h.position.set(CX + bar.x0 + 0.4 + Math.floor(i / 2) * 0.75, bar.y, bar.z - 0.1);
        h.rotation.set(0, 0, 0);
        h.userData.mode = "roost";
      });
      await lab.wait(0.25);
    }
  } finally {
    state.playing = false;
  }
  lab.setHour(12);
  state.hens.forEach((h) => {
    h.position.set(rand(bounds.x0, bounds.x1), 0, rand(bounds.z0, bounds.z1));
    h.userData.mode = "idle";
    wanderIn(h, bounds);
  });
  if (!waterOut && !feedOut) lab.log("Both lasted the week, with some to spare.", "good");
  if (waterOut && (!feedOut || waterOut <= feedOut)) lab.log("Water ran out first. It usually does.", "");
  show([{ label: "Left after 7 days", value: `Feed ${Math.round((feed / capF) * 100)}%, water ${Math.round((water / capW) * 100)}%` }]);
  lab.complete("week");
  if (lab.values.weather === "hot") {
    lab.toast("Hot weather nearly doubles how much they drink. Check water every day in summer.", waterOut ? "bad" : "", 6);
    lab.complete("hot");
  }
  if (!waterOut && !feedOut && lab.values.hens >= 6) lab.complete("lasts");
  if (!lab.values.hang) {
    lab.toast("On the ground, hens scratch feed out and kick dirt in. Hang it at about back height.", "bad", 6);
    lab.complete("ground");
  }
  if (lab.values.weather === "cold") lab.log("In freezing weather, the water may freeze long before it runs out. See Water that doesn't freeze.");
}

function reset() {
  lab.clearLog();
  spillGroup.clear();
  setFeederLevel(feeder, 1);
  setWatererLevel(waterer, 1);
  today = 0;
  lab.hudRight("");
  lab.setHour(10);
  buildHens();
  placeGear();
  show();
  lab.resetView();
}

lab.start({
  steps: [
    { id: "week", title: "A normal week", text: "Press Play a week and watch the feeder and waterer go down." },
    { id: "hot", title: "A hot week", text: "Switch to hot weather and play again. Watch the water." },
    { id: "lasts", title: "Big enough", text: "With 6 or more hens, pick a feeder and waterer that both last all week." },
    { id: "ground", title: "Feeder on the ground", text: "Turn off Hang the feeder and play a week." },
  ],
  parts: [
    { key: "feeder", name: "Hanging feeder", text: "Hang it so the tray is about level with the hens' backs. Less spilled feed, less dirt in it, and fewer rats." },
    { key: "waterer", name: "Waterer", text: "Bigger lasts longer, but still check it every day. Scrub it weekly so it doesn't grow slime." },
    { key: "stand", name: "Waterer stand", text: "A block or stand keeps bedding and dirt from being kicked into the water." },
  ],
  controls: [
    { type: "slider", key: "hens", name: "Hens", min: 2, max: 12, value: 6, format: (v) => String(v) },
    { type: "choice", key: "weather", name: "Weather", value: "mild", options: Object.entries(WEATHER).map(([value, w]) => ({ value, label: w.name })) },
    { type: "choice", key: "feeder", name: "Feeder", value: "10", options: Object.keys(FEEDERS).map((v) => ({ value: v, label: `${v} lb` })) },
    { type: "choice", key: "waterer", name: "Waterer", value: "3", options: Object.keys(WATERERS).map((v) => ({ value: v, label: `${v} gal` })) },
    { type: "toggle", key: "hang", name: "Hang the feeder", on: "At back height", off: "On the ground", value: true },
  ],
  actions: [{ id: "playBtn", label: "Play a week", run: playWeek }],
  onControl(key) {
    if (key === "hens") buildHens();
    placeGear();
    setFeederLevel(feeder, 1);
    setWatererLevel(waterer, 1);
    spillGroup.clear();
    show();
  },
  reset,
});
buildHens();
placeGear();
show();
