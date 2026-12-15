// Coop Lab lesson: "The daily check".
// Let the flock out, watch them for a minute, and click the hen who looks a little off.

import { createLab, THREE, rand, ellipsoid, clockText } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, setCombColor, makeCoop, makeRun, makeFeeder, makeWaterer } from "./models.js";

let morning = 1;
const lab = createLab({
  env: "yard",
  hour: 6.5,
  clockFormat: (h) => `Morning ${morning} · ${clockText(h)}`,
  view: { target: [1.5, 1.4, 0], radius: 18, theta: 0.38, phi: 1.1, minRadius: 2.5 },
});
const { scene } = lab;

const CX = -4;
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.6 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
coop.setCutaway(true);
const run = makeRun({ x0: -1, x1: 11, z0: -4.5, z1: 4.5, h: 6, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const bounds = run.bounds;
const feeder = makeFeeder();
feeder.position.set(5, 0.5, -2.6);
scene.add(feeder);
const waterer = makeWaterer();
waterer.position.set(8, 0.4, 2.4);
scene.add(waterer);
const COMB_RED = 0xd8352a;
const COMB_PALE = 0xe9b3ad;
const N = 6;

const PROBLEMS = {
  missing: {
    step: "count",
    found: "She stayed inside. A hen who won't come out in the morning is usually unwell.",
    next: "Pick her up, check her over, and keep her somewhere quiet and warm with food and water where you can watch her.",
    hint: "Count heads before anything else. How many came out?",
  },
  comb: {
    step: "comb",
    found: "Her comb is pale instead of bright red.",
    next: "A pale comb can mean she's stopped laying, is molting, or is unwell. Check for mites around her vent and under her wings, and watch whether she's eating.",
    hint: "Look at the heads. Is every comb the same bright red?",
  },
  limp: {
    step: "walk",
    found: "She's limping.",
    next: "Check the bottom of her foot for a swollen pad or a scab. That's often bumblefoot. Also look for a cut or a stuck toe. Lower roosts help heavy hens land softly.",
    hint: "Watch how each hen walks.",
  },
  posture: {
    step: "posture",
    found: "She's standing apart, hunched and puffed up, with her tail down.",
    next: "That's the classic look of a sick hen. Separate her, check her crop, vent and droppings, and call a vet who sees poultry if she's no better.",
    hint: "Who isn't moving around with the others?",
  },
  vent: {
    step: "vent",
    found: "The feathers below her vent are dirty and stuck together.",
    next: "Look closer. It can mean diarrhea, worms, or eggs that won't come out. Clean her up with warm water and watch her droppings.",
    hint: "Look at the back end of each hen, under the tail.",
  },
  crop: {
    step: "crop",
    found: "Her crop is still full and round this morning.",
    next: "A crop should be empty by morning. Feel it. If it's hard or squishy and still full by midday, take away food for a few hours and watch her. A sour or stuck crop may need a vet.",
    hint: "Look at the front of each hen, at the base of the neck.",
  },
};
const ORDER = ["missing", "comb", "limp", "posture", "vent", "crop"];

/* ----- hens ----- */
const state = { hens: [], sick: null, problem: null, awaiting: false, wrong: 0, out: 0, found: false };
function buildHens() {
  state.hens.forEach((h) => h.parent && h.parent.remove(h));
  lab.pickables.length = 0;
  state.hens = [];
  for (let i = 0; i < N; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.userData.pick = true;
    // a spot for a dirty vent and a full crop, hidden until needed
    const vent = ellipsoid(0.1, 1, 0.75, 0.5, 0x5a4630, 0, 0.42, -0.5);
    vent.visible = false;
    h.userData.body.add(vent);
    const crop = ellipsoid(0.17, 1, 0.95, 0.85, 0xe6c9a8, 0, 0.8, 0.5);
    crop.visible = false;
    h.userData.body.add(crop);
    h.userData.ventMark = vent;
    h.userData.cropBulge = crop;
    scene.add(h);
    state.hens.push(h);
    lab.pickables.push(h);
  }
}
function healthy(h) {
  const u = h.userData;
  u.limp = 0;
  u.hunch = 0;
  u.fluff = 0;
  u.speed = 1.4;
  setCombColor(h, COMB_RED);
  u.ventMark.visible = false;
  u.cropBulge.visible = false;
  u.sick = false;
}
function roostAll() {
  state.hens.forEach((h, i) => {
    healthy(h);
    const r = coop.roosts[0];
    h.position.set(CX + r.x0 + 0.4 + i * 0.85, r.y, r.z - 0.1);
    h.rotation.set(0, 0, 0);
    h.userData.mode = "roost";
  });
  coop.setDoor(false);
}
lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, bounds)));

function choose() {
  const pick = lab.values.problem;
  if (pick !== "surprise") return pick;
  // pick one they haven't found yet, so a few mornings cover them all
  const left = ORDER.filter((k) => !lab.isDone(PROBLEMS[k].step) && k !== state.problem);
  const pool = left.length ? left : ORDER.filter((k) => k !== state.problem);
  return pool[Math.floor(rand(0, pool.length))];
}

const rampTop = () => coop.parts.rampTop.clone().add(new THREE.Vector3(CX, 0, 0));
const rampBottom = () => coop.parts.rampBottom.clone().add(new THREE.Vector3(CX, 0, 0));

async function letOut(h, i) {
  const u = h.userData;
  await lab.wait(0.5 + i * 0.55);
  u.mode = "walk";
  const spot = new THREE.Vector3(rand(bounds.x0 + 2, bounds.x1), 0, rand(bounds.z0, bounds.z1));
  if (u.sick && state.problem === "posture") spot.set(bounds.x1 - 0.2, 0, bounds.z0 + 0.3);
  const speed = u.limp ? 1.1 : 2.2;
  await lab.moveTo(h, [new THREE.Vector3(CX + 2.6, coop.roosts[0].y - 0.08, 0), rampTop(), rampBottom(), spot], speed);
  if (u.sick && state.problem === "posture") {
    u.mode = "idle";
    h.rotation.y = -2.4;
  } else wanderIn(h, bounds);
  state.out++;
  lab.hudRight(`${state.out} out`);
}

async function startMorning() {
  if (state.started) morning++;
  state.started = true;
  lab.resetView();
  lab.clearLog();
  lab.clearSelection?.();
  roostAll();
  lab.setHour(6.5);
  state.problem = choose();
  state.awaiting = false;
  state.found = false;
  state.wrong = 0;
  state.out = 0;
  const sick = state.hens[Math.floor(rand(0, N))];
  state.sick = sick;
  const u = sick.userData;
  u.sick = true;
  ({
    missing: () => {
      u.hunch = 1;
      u.fluff = 1;
    },
    comb: () => setCombColor(sick, COMB_PALE),
    limp: () => (u.limp = 1),
    posture: () => {
      u.hunch = 1;
      u.fluff = 1;
    },
    vent: () => (u.ventMark.visible = true),
    crop: () => (u.cropBulge.visible = true),
  })[state.problem]();
  lab.log("You open the pop door. Watch them come out.");
  await lab.wait(0.6);
  coop.setDoor(true);
  const leaving = state.hens.filter((h) => !(h === sick && state.problem === "missing"));
  if (state.problem === "missing") {
    sick.position.set(CX - 1.6, 2.06, 0.6);
    sick.rotation.y = 0.8;
    sick.userData.mode = "idle";
  }
  await lab.tween(0.1, () => lab.setHour(6.6));
  await Promise.all([
    ...leaving.map((h, i) => letOut(h, i)),
    lab.tween(leaving.length * 0.55 + 3, (k) => lab.setHour(6.6 + k * 0.5)),
  ]);
  lab.log(`${state.out} of ${N} hens came out.`, state.out < N ? "bad" : "");
  lab.log("Watch them for a minute, then click the hen who looks a little off.");
  state.awaiting = true;
  show();
}

function show() {
  lab.readout([
    { label: "Hens out", value: `${state.out} of ${N}`, tone: state.out < N && state.awaiting ? "bad" : "" },
    { label: "Found this morning", value: state.found ? "Yes" : state.awaiting ? "Still looking" : "Not started" },
    { label: "Problems found", value: `${ORDER.filter((k) => lab.isDone(PROBLEMS[k].step)).length} of ${ORDER.length}` },
  ]);
}

function onPick(o) {
  if (!o.userData.hen) return false;
  if (!state.awaiting) {
    lab.toast("Press Start a morning first.", "", 3);
    return true;
  }
  const p = PROBLEMS[state.problem];
  const pos = o.position.clone().add(new THREE.Vector3(0, 0.6, 0));
  if (o === state.sick) {
    state.awaiting = false;
    state.found = true;
    lab.flyTo({ target: pos.toArray(), radius: 4.5 });
    lab.log(p.found, "bad");
    lab.log(p.next, "good");
    lab.toast("Good catch. Small changes like this are the first sign.", "good", 4);
    lab.complete(p.step);
    lab.hudRight("");
    show();
  } else {
    state.wrong++;
    lab.log("She looks fine: bright comb, clean feathers, walking and eating normally.");
    if (state.wrong >= 2) lab.toast(`Hint: ${p.hint}`, "", 5);
  }
  return true;
}

function reset() {
  lab.clearLog();
  state.awaiting = false;
  state.found = false;
  state.out = 0;
  roostAll();
  lab.setHour(6.5);
  lab.hudRight("");
  show();
  lab.resetView();
}

buildHens();
lab.tag(feeder, "feeder");

lab.start({
  steps: [
    { id: "count", title: "Count heads", text: "Some mornings a hen doesn't come out. Count, then find her." },
    { id: "comb", title: "Comb", text: "Find the hen whose comb isn't bright red." },
    { id: "walk", title: "Walk", text: "Find the hen who's limping." },
    { id: "posture", title: "Posture", text: "Find the hen standing apart, hunched and puffed up." },
    { id: "vent", title: "Vent", text: "Find the hen with dirty feathers under her tail." },
    { id: "crop", title: "Crop", text: "Find the hen whose crop is still full in the morning." },
  ],
  parts: [
    { key: "count", name: "Count", text: "Count every bird, every morning and every night. A missing or hiding hen is the first thing to notice." },
    { key: "comb", name: "Comb", text: "Bright red on a laying hen. Pale or purple is worth a closer look." },
    { key: "walk", name: "Walk", text: "Watch each hen take a few steps. Limping often means a sore foot." },
    { key: "posture", name: "Posture", text: "A healthy hen is busy. One standing alone, hunched and fluffed up, is usually sick." },
    { key: "vent", name: "Vent", text: "Feathers under the tail should be clean and fluffy, not caked." },
    { key: "crop", name: "Crop", text: "The crop fills during the day and should be empty by morning." },
    { key: "feeder", name: "Feeder", text: "Watch who comes to eat. A hen who doesn't is telling you something." },
  ],
  controls: [
    {
      type: "choice",
      key: "problem",
      name: "This morning",
      value: "surprise",
      options: [{ value: "surprise", label: "Surprise me" }, ...ORDER.map((k) => ({ value: k, label: { missing: "Count", comb: "Comb", limp: "Walk", posture: "Posture", vent: "Vent", crop: "Crop" }[k] }))],
    },
  ],
  actions: [{ id: "playBtn", label: "Start a morning", run: startMorning }],
  onPick,
  reset,
});
roostAll();
show();
