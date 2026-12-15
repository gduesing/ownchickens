// Coop Lab lesson: "After an attack".
// Something got in last night. Find the way in, fix it, and see if it holds.

import { createLab, THREE, rand, mat, box, ellipsoid, cyl, meshPanel } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeRaccoon, makeFox, makeWeasel, animatePredator } from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 8,
  clock: false,
  view: { target: [1, 2.6, 0], radius: 27, theta: 0.42, phi: 1.12, minRadius: 4 },
});
const { scene } = lab;

const CX = -4;
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.5 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
const run = makeRun({ x0: -1, x1: 11, z0: -4, z1: 4, h: 6, roof: true, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const o = coop.o;
const W = (x, y, z) => new THREE.Vector3(CX + x, y, z);

const predators = { raccoon: makeRaccoon(), fox: makeFox(), weasel: makeWeasel() };
Object.values(predators).forEach((p) => scene.add(p));

/* ----- the five ways in ----- */
const WAYS = {
  window: {
    predator: "raccoon",
    fix: "Hardware cloth over the window",
    weak: "Chicken wire. Feathers are caught in it and it's pushed in at one corner. A raccoon can reach right through.",
    solid: "Half-inch hardware cloth, screwed down with washers. Nothing reaches through this.",
    morning: "Feathers stuck in the window wire and more on the ground under it.",
  },
  latch: {
    predator: "raccoon",
    fix: "A two-step latch on the pop door",
    weak: "A simple hook latch, and the door was found open this morning. Raccoons can flip a hook in seconds.",
    solid: "A spring bolt plus a carabiner. It takes two different motions to open.",
    morning: "The pop door was standing open this morning, with muddy prints on the ramp.",
  },
  eave: {
    predator: "weasel",
    fix: "Close the gap under the roof",
    weak: "A gap about an inch tall where the roof meets the back wall. Plenty for a weasel.",
    solid: "Covered with hardware cloth, no gaps over half an inch.",
    morning: "Several birds hurt or lost inside a closed coop, and feathers everywhere inside.",
  },
  floor: {
    predator: "weasel",
    fix: "Patch the floor from below",
    weak: "One corner board is soft and broken through from underneath. A mink or weasel came up this way.",
    solid: "Solid plywood, with hardware cloth stapled under it.",
    morning: "Feathers inside the coop, a closed door, and a broken board under one corner.",
  },
  dig: {
    predator: "fox",
    fix: "A wire apron around the run",
    weak: "The fence stops at the ground. There's fresh digging under it, and the pop door stays open into the run at night.",
    solid: "A two-foot apron of hardware cloth lies flat on the ground around the run. Diggers give up at the edge.",
    morning: "A hole under the run fence and a trail of feathers leading away.",
  },
};
const WAY_KEYS = Object.keys(WAYS);

/* ----- fixes you can see ----- */
const fixes = {};
// window: hardware cloth
{
  const win = coop.parts.window;
  const b = new THREE.Box3().setFromObject(win);
  const c = b.getCenter(new THREE.Vector3());
  const panel = meshPanel(1.8, 1.1);
  panel.position.copy(c).sub(coop.group.position);
  panel.position.z += 0.08;
  panel.scale.set(1, 1, 1);
  panel.traverse((m) => m.material && (m.material = m.material.clone()));
  panel.traverse((m) => m.material && m.material.color && m.material.color.set(0x333333));
  coop.group.add(panel);
  fixes.window = panel;
}
// latch: a bolt and carabiner beside the door
{
  const g = new THREE.Group();
  g.add(box(0.06, 0.1, 0.4, 0x777777, o.w / 2 + 0.06, o.floorY + 0.7, 0.75));
  g.add(cyl(0.05, 0.05, 0.18, 0xc0a040, o.w / 2 + 0.1, o.floorY + 0.7, 0.95, 8));
  coop.group.add(g);
  fixes.latch = g;
}
// eave: gap and the board that covers it
const eaveGap = box(1.2, 0.1, 0.05, 0x0d0d0d, o.w / 2 - 1.4, o.floorY + o.h - 0.05, -o.d / 2 - 0.02);
coop.group.add(eaveGap);
{
  const p = meshPanel(1.4, 0.3);
  p.position.set(o.w / 2 - 1.4, o.floorY + o.h - 0.1, -o.d / 2 - 0.08);
  p.rotation.y = Math.PI;
  coop.group.add(p);
  fixes.eave = p;
}
// floor: broken board, and a patch under it
const brokenBoard = box(1.1, 0.06, 1.1, 0x1d1510, o.w / 2 - 0.8, o.floorY - 0.18, -o.d / 2 + 0.8);
coop.group.add(brokenBoard);
fixes.floor = box(1.6, 0.08, 1.6, 0xb89a6d, o.w / 2 - 0.8, o.floorY - 0.22, -o.d / 2 + 0.8);
coop.group.add(fixes.floor);
// dig: apron around the run
{
  const g = new THREE.Group();
  const strips = [
    [6, 2, 12, 4.95, 0],
    [6, 2, 12, -4.95, 0],
    [2, 8, 2, 0, 1],
    [2, 8, 12, 0, 1],
  ];
  strips.forEach(([w, d, x, z, side]) => {
    const p = meshPanel(side ? 2 : 12, side ? 8 : 2);
    p.rotation.x = -Math.PI / 2;
    p.position.set(side ? (x === 2 ? -2 : 12) : 5, 0.04, z);
    g.add(p);
  });
  scene.add(g);
  fixes.dig = g;
}

/* ----- inspectable spots ----- */
const P = coop.parts;
lab.tag(P.window, "window");
lab.tag(P.popdoor, "latch");
lab.tag(eaveGap, "eave");
lab.tag(brokenBoard, "floor");
lab.tag(run.panels, "dig");
lab.tag(P.ramp, "ramp");
lab.tag(run.roof, "runroof");

/* ----- hens ----- */
const runBounds = run.bounds;
const state = { hens: [], weak: "window", fixed: new Set(), day: 1, lost: 0, clues: [], inspected: false, solved: new Set(), triedWrong: false, done: 0 };

function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  for (let i = 0; i < 7; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    scene.add(h);
    state.hens.push(h);
  }
}
const alive = () => state.hens.filter((h) => h.visible);
const roostSpot = (i) => {
  const r = coop.roosts[0];
  return W(r.x0 + 0.4 + i * 0.75, r.y, r.z - 0.1);
};
function toRun(h) {
  h.position.set(rand(runBounds.x0, runBounds.x1), 0, rand(runBounds.z0, runBounds.z1));
  h.rotation.set(0, rand(0, 6), 0);
  wanderIn(h, runBounds);
}
lab.onFrame((dt, t) => {
  state.hens.forEach((h) => updateHen(h, dt, t, runBounds));
  Object.values(predators).forEach((p) => animatePredator(p, t));
});

/* ----- clues ----- */
function feathers(pos, color, n = 14, spread = 0.6) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const f = ellipsoid(0.07, 1, 0.25, 2.2, i % 3 ? color : 0xf2ece0, rand(-spread, spread), 0.03, rand(-spread, spread));
    f.rotation.y = rand(0, 6);
    g.add(f);
  }
  g.position.copy(pos);
  return g;
}
function hole(pos) {
  const g = new THREE.Group();
  g.add(cyl(0.55, 0.45, 0.05, 0x2b2219, 0, 0.03, 0, 16));
  for (let i = 0; i < 7; i++) g.add(ellipsoid(0.22, 1.4, 0.5, 1, 0x8a6f4b, Math.cos(i) * 0.85, 0.05, Math.sin(i) * 0.85 + 0.4, 0));
  g.position.copy(pos);
  return g;
}
function addClue(obj) {
  scene.add(obj);
  state.clues.push(obj);
}
function clearClues() {
  state.clues.forEach((c) => scene.remove(c));
  state.clues = [];
}
function leaveClues(way, color) {
  if (way === "window") {
    addClue(feathers(W(-o.w / 2 + 1.6, 0.04, o.d / 2 + 0.4), color, 10, 0.4));
    const f = feathers(W(-o.w / 2 + 1.6, o.floorY + o.h * 0.62 - 0.4, o.d / 2 + 0.14), color, 6, 0.4);
    f.rotation.x = Math.PI / 2;
    addClue(f);
  } else if (way === "latch") {
    for (let i = 0; i < 6; i++) addClue(Object.assign(ellipsoid(0.08, 1, 0.2, 1.3, 0x3d3026, 0, 0, 0, 0), {}));
    state.clues.slice(-6).forEach((m, i) => m.position.set(CX + o.w / 2 + 0.5 + i * 0.3, 0.6 + i * 0.25, i % 2 ? 0.2 : -0.2));
  } else if (way === "dig") {
    addClue(hole(new THREE.Vector3(6, 0, 4.4)));
    addClue(feathers(new THREE.Vector3(7.5, 0.03, 6.6), color, 10, 0.5));
  } else {
    addClue(feathers(W(0.4, o.floorY + 0.14, 0.1), color, 22, 1.5));
  }
}
function showWeakness() {
  eaveGap.visible = state.weak === "eave" && !state.fixed.has("eave");
  brokenBoard.visible = state.weak === "floor" && !state.fixed.has("floor");
  // the hook latch fails only when it's the weak spot
  WAY_KEYS.forEach((k) => {
    // everything except the weak spot starts out solid this time
    fixes[k].visible = k !== state.weak || state.fixed.has(k);
  });
  coop.setDoor(state.weak === "latch" || state.weak === "dig");
}

function numbers() {
  lab.hudLeft(`Day ${state.day}`);
  lab.readout([
    { label: "Hens", value: `${alive().length} of 7`, tone: state.lost ? "bad" : "good" },
    { label: "Nights safe", value: String(state.done), tone: state.done ? "good" : "" },
    { label: "Fix ready", value: lab.values.fix === "none" ? "None" : "Yes" },
  ]);
}

/* ----- a new case ----- */
function newCase(first = false) {
  clearClues();
  const options = WAY_KEYS.filter((k) => !state.solved.has(k) && k !== state.weak);
  state.weak = first ? WAY_KEYS[Math.floor(Math.random() * WAY_KEYS.length)] : options[Math.floor(Math.random() * options.length)] ?? WAY_KEYS[0];
  state.fixed = new Set();
  state.inspected = false;
  buildHens();
  // last night's loss
  const gone = alive()[0];
  gone.visible = false;
  state.lost = 7 - alive().length;
  leaveClues(state.weak, gone.userData.color);
  showWeakness();
  alive().forEach(toRun);
  lab.setHour(8);
  lab.set("fix", "none", false);
  lab.clearLog();
  lab.log(`Morning, day ${state.day}. A hen is missing. ${WAYS[state.weak].morning}`, "bad");
  lab.log("Click the coop and run to look for the way in. Whatever it was will be back tonight.");
  numbers();
}

/* ----- tonight ----- */
async function playTonight() {
  const way = state.weak;
  const pick = lab.values.fix;
  const fixedWay = WAY_KEYS.find((k) => WAYS[k].fix === pick || k === pick);
  if (fixedWay) {
    state.fixed.add(fixedWay);
    fixes[fixedWay].visible = true;
    if (fixedWay === "eave") eaveGap.visible = false;
    if (fixedWay === "floor") brokenBoard.visible = false;
    lab.log(`You spent the afternoon on this: ${WAYS[fixedWay].fix.toLowerCase()}.`);
  } else {
    lab.log("No fix today.", "bad");
  }
  // dusk: everyone to the roost (the door stays open only in the dig case)
  lab.setHour(20.5);
  coop.setDoor(way === "dig");
  if (way === "latch" && state.fixed.has("latch")) coop.setDoor(false);
  alive().forEach((h, i) => {
    h.position.copy(roostSpot(i));
    h.rotation.set(0, 0, 0);
    h.userData.mode = "roost";
  });
  await lab.wait(0.6);
  lab.setHour(23);
  const kind = WAYS[way].predator;
  const a = predators[kind];
  a.visible = true;
  a.rotation.set(0, 0, 0);
  a.position.y = 0;
  const holds = state.fixed.has(way);
  let target;
  if (way === "window") target = W(-o.w / 2 + 1.6, 0, o.d / 2 + 0.6);
  else if (way === "latch") target = W(o.w / 2 + 0.6, 0, 0.6);
  else if (way === "eave") target = W(o.w / 2 - 1.4, 0, -o.d / 2 - 0.4);
  else if (way === "floor") target = W(o.w / 2 - 0.8, 0, -o.d / 2 + 0.8);
  else target = new THREE.Vector3(6, 0, 5);
  a.position.set(target.x + 8, 0, target.z + 9);
  lab.flyTo({ target: [target.x, 1.8, target.z], radius: 13, theta: 0.5, phi: 1.1 });
  await lab.moveTo(a, [target], kind === "fox" ? 5 : 3.5);
  lab.log(`Near midnight. The ${kind} came back to the same spot.`);
  a.userData.digging = true;
  await lab.wait(1.8);
  a.userData.digging = false;
  if (holds) {
    lab.flash(way, 0x5fbf6a, 2.2);
    lab.log(`It worked at the ${way === "dig" ? "fence" : "spot"} for a while and couldn't get in.`, "good");
    // it tests one more place, which is solid too
    const other = W(-o.w / 2 - 0.5, 0, 0);
    await lab.moveTo(a, [other], 3.5);
    await lab.wait(0.8);
    await lab.moveTo(a, [new THREE.Vector3(-16, 0, 12)], 4);
    a.visible = false;
    state.done++;
    state.solved.add(way);
    lab.complete("fixed");
    if (state.done >= 3) lab.complete("three");
    lab.setHour(7);
    lab.toast(`The ${WAYS[way].fix.toLowerCase().replace(/^a /, "")} held. Every hen made it through the night.`, "good", 5);
    lab.log("Morning. Everyone is here.", "good");
    alive().forEach(toRun);
    state.day++;
    numbers();
    lab.resetView();
    if (state.done < WAY_KEYS.length) {
      await lab.wait(2.5);
      newCase();
    }
    return;
  }
  // it gets in
  const victim = alive()[alive().length - 1];
  if (victim) {
    lab.burst(victim.position.clone().add(new THREE.Vector3(0, 0.5, 0)), victim.userData.color, 18, 2.4, 0.1);
    victim.visible = false;
  }
  lab.log(`It got in the same way again${fixedWay ? `. The ${WAYS[fixedWay].fix.toLowerCase().replace(/^a /, "")} didn't cover this spot` : ""}.`, "bad");
  await lab.moveTo(a, [new THREE.Vector3(-16, 0, 12)], 4);
  a.visible = false;
  if (fixedWay) {
    state.triedWrong = true;
    lab.complete("wrong");
  }
  state.day++;
  state.lost = 7 - alive().length;
  lab.setHour(7);
  alive().forEach(toRun);
  lab.toast(fixedWay ? "A good fix, but not for this way in. Look again at the clues." : "With no fix, it came straight back. Fix something before dark.", "bad", 5);
  lab.log(`Morning, day ${state.day}. ${WAYS[way].morning}`, "bad");
  lab.resetView();
  numbers();
}

lab.onSelectPart = (key) => {
  if (key === state.weak && !state.fixed.has(key)) {
    if (!state.inspected) lab.log("Found it. This is how it got in.", "good");
    state.inspected = true;
    lab.complete("found");
  }
};

function reset() {
  Object.values(predators).forEach((p) => (p.visible = false));
  state.day = 1;
  state.done = 0;
  state.solved.clear();
  newCase(true);
  lab.resetView();
}

const text = (k) => () => (k === state.weak && !state.fixed.has(k) ? WAYS[k].weak : WAYS[k].solid);

lab.start({
  steps: [
    { id: "found", title: "Find the way in", text: "Read the clues, then click the spot it got through." },
    { id: "fixed", title: "Fix it before dark", text: "Pick the fix for that spot and play tonight. Every hen should make it." },
    { id: "wrong", title: "The wrong fix", text: "Play a night with a fix for some other spot and see what happens." },
    { id: "three", title: "Three safe nights", text: "Solve three different break-ins." },
  ],
  parts: [
    { key: "window", name: "Coop window", text: text("window") },
    { key: "latch", name: "Pop door latch", text: text("latch") },
    { key: "eave", name: "Back of the roof", text: text("eave") },
    { key: "floor", name: "Coop floor from below", text: text("floor") },
    { key: "dig", name: "Bottom of the run fence", text: text("dig") },
    { key: "runroof", name: "Run roof", text: "Hardware cloth over the top. Nothing climbed in from above." },
    { key: "ramp", name: "Ramp", text: () => (state.weak === "latch" && !state.fixed.has("latch") ? "Muddy prints going up the ramp to the door. Whatever it was walked right in." : "Just the hens' own tracks.") },
  ],
  controls: [
    {
      type: "choice", key: "fix", name: "Today's fix", value: "none",
      options: [{ value: "none", label: "No fix" }, ...WAY_KEYS.map((k) => ({ value: k, label: WAYS[k].fix }))],
      note: () => "You have time for one fix before dark",
    },
  ],
  actions: [{ id: "playBtn", label: "Play tonight", run: playTonight }],
  onControl: () => numbers(),
  reset,
});
newCase(true);
