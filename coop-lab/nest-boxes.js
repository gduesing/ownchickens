// Coop Lab lesson: "Nest boxes".
// Set up the boxes, play a laying morning and a night, and see where eggs end up.

import { createLab, THREE, rand, mat } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeEgg } from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 7,
  view: { target: [0, 3.2, -0.4], radius: 14, theta: 0.32, phi: 0.98, minRadius: 4 },
});
const { scene } = lab;

const coop = makeCoop({ w: 7, d: 4.4, h: 4.4, floorY: 2, x: 0, z: 0, window: false, roosts: [{ y: 2.2, z: 1.2, len: 5.2 }] });
scene.add(coop.group);
coop.setCutaway(true);
const P = coop.parts;
lab.tag(P.roost, "roost");
lab.tag(P.nests, "nests");
lab.tag(P.bedding, "floor");

const HEIGHTS = { low: 0.45, high: 2.7 };
const state = { hens: [], eggs: [], dirty: new Set(), busy: [], floorEggs: 0, boxEggs: 0, dirtyEggs: 0 };
const o = coop.o;
const inside = { x0: -o.w / 2 + 0.6, x1: o.w / 2 - 0.6, z0: 0.2, z1: o.d / 2 - 0.4, y: o.floorY + 0.06 };

function buildBoxes() {
  coop.setNests(lab.values.boxes, HEIGHTS[lab.values.height], lab.values.curtains);
  state.busy = coop.nestSlots.map(() => false);
  state.dirty.clear();
  clearEggs();
  if (lab.values.fake) {
    coop.nestSlots.forEach((s) => {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), mat(0xf4f1ea));
      f.position.set(s.x - 0.25, s.y + 0.03, s.z + 0.2);
      s.group.add(f);
    });
  }
}

function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  for (let i = 0; i < lab.values.hens; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(rand(inside.x0, inside.x1), inside.y, rand(inside.z0, inside.z1));
    h.rotation.y = rand(0, 6);
    scene.add(h);
    wanderIn(h, inside);
    state.hens.push(h);
  }
  // the last hen is a young one that just started laying
  const pullet = state.hens[state.hens.length - 1];
  pullet.scale.setScalar(0.85);
  pullet.userData.pullet = true;
}

function clearEggs() {
  state.eggs.forEach((e) => e.parent && e.parent.remove(e));
  state.eggs = [];
  state.floorEggs = 0;
  state.boxEggs = 0;
  state.dirtyEggs = 0;
}

function showNumbers() {
  const needed = Math.ceil(lab.values.hens / 4);
  lab.readout([
    { label: "Eggs in boxes", value: String(state.boxEggs), tone: state.boxEggs ? "good" : "" },
    { label: "Floor eggs", value: String(state.floorEggs), tone: state.floorEggs ? "bad" : "" },
    { label: "Dirty eggs", value: String(state.dirtyEggs), tone: state.dirtyEggs ? "bad" : "" },
    { label: "Boxes needed", value: `${needed}`, tone: lab.values.boxes >= needed ? "good" : "bad" },
  ]);
}

lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, inside)));

function addEgg(parent, pos, dirty) {
  const e = makeEgg(dirty ? 0x8a6a45 : [0xd9a777, 0xf2ece0, 0xc98a55][state.eggs.length % 3]);
  e.position.copy(pos);
  e.rotation.z = Math.PI / 2;
  e.rotation.y = rand(0, 3);
  parent.add(e);
  state.eggs.push(e);
}

const slotWorld = (s) => new THREE.Vector3(s.x, s.y, s.z);
const frontOf = (s, k = 0) => new THREE.Vector3(s.x + k * 0.55, inside.y, s.z + 1.05 + k * 0.1);

async function layOne(h, i, log) {
  const u = h.userData;
  await lab.wait(i * 0.75 + rand(0, 0.2));
  u.mode = "walk";
  const slots = coop.nestSlots;
  const usable = lab.values.curtains || lab.values.fake || !u.pullet;
  if (!usable) {
    const corner = new THREE.Vector3(inside.x1 - 0.1, inside.y, inside.z1);
    await lab.moveTo(h, [corner], 1.6);
    u.lie = 0.6;
    await lab.wait(1.4);
    addEgg(scene, corner.clone().add(new THREE.Vector3(0, 0.08, -0.25)), false);
    state.floorEggs++;
    u.lie = 0;
    log.push("pullet");
    lab.log("The young hen laid in a bright corner instead of a box.", "bad");
    wanderIn(h, inside);
    return;
  }
  // everyone heads for the same favorite box first
  const queueSpot = state.busy.filter(Boolean).length;
  await lab.moveTo(h, [frontOf(slots[0], Math.min(queueSpot, 3) * 0.9)], 1.8);
  let waited = 0;
  let take = -1;
  while (take < 0) {
    if (!state.busy[0]) take = 0;
    else {
      if (waited > 0.3) log.push("line");
      const free = state.busy.findIndex((b) => !b);
      if (free > 0 && waited > 1.1) take = free;
      else if (waited > 3.4) break;
      else {
        await lab.wait(0.25);
        waited += 0.25;
      }
    }
  }
  if (take < 0) {
    const spot = new THREE.Vector3(rand(inside.x0, inside.x1), inside.y, inside.z1);
    await lab.moveTo(h, [spot], 1.6);
    u.lie = 0.6;
    await lab.wait(1.2);
    addEgg(scene, spot.clone().add(new THREE.Vector3(0, 0.08, -0.25)), false);
    state.floorEggs++;
    u.lie = 0;
    log.push("floor");
    lab.log("She gave up waiting for a box and laid on the floor.", "bad");
    wanderIn(h, inside);
    showNumbers();
    return;
  }
  state.busy[take] = true;
  const s = slots[take];
  await lab.moveTo(h, [frontOf(s), slotWorld(s).add(new THREE.Vector3(0, 0, 0.1))], 2.2);
  h.rotation.y = Math.PI;
  u.lie = 0.6;
  u.fluff = 0.3;
  await lab.wait(1.6);
  const dirty = state.dirty.has(take);
  const count = state.eggs.filter((e) => e.parent === s.group).length;
  addEgg(s.group, new THREE.Vector3(s.x - 0.2 + count * 0.13, s.y + 0.03, s.z - 0.05 + (count % 2) * 0.12), dirty);
  state.boxEggs++;
  if (dirty) state.dirtyEggs++;
  u.lie = 0;
  u.fluff = 0;
  state.busy[take] = false;
  log.push(take === 0 ? "fav" : "other");
  if (u.pullet) log.push("pulletBox");
  await lab.moveTo(h, [frontOf(s)], 2);
  wanderIn(h, inside);
  showNumbers();
}

async function playMorning() {
  lab.clearLog();
  clearEggs();
  showNumbers();
  lab.setHour(7);
  lab.resetView();
  state.hens.forEach((h) => {
    h.userData.mode = "idle";
    h.userData.lie = 0;
    h.userData.fluff = 0;
    h.position.set(rand(inside.x0, inside.x1), inside.y, rand(inside.z0, inside.z1));
    wanderIn(h, inside);
  });
  lab.log("Morning. Most hens lay in the first few hours after sunrise.");
  const log = [];
  const clock = lab.clockTo(11, 4 + state.hens.length * 1.2);
  // not every hen lays every day: skip one in a big flock
  const layers = state.hens.filter((h, i) => state.hens.length < 5 || i !== 1);
  await Promise.all(layers.map((h, i) => layOne(h, i, log)));
  await clock;
  const fav = log.filter((x) => x === "fav").length;
  lab.log(`${state.boxEggs} eggs in boxes, ${fav} of them in the same favorite box.`, state.floorEggs ? "" : "good");
  if (log.includes("line")) lab.complete("share");
  if (log.includes("floor")) lab.complete("toofew");
  if (log.includes("pulletBox")) lab.complete("pullet");
  if (!state.floorEggs && state.hens.length >= 6 && !state.dirtyEggs) lab.complete("enough");
  if (state.floorEggs) {
    lab.toast(log.includes("floor") ? "There weren't enough boxes for the morning rush, so eggs ended up on the floor." : "A young hen picked a corner. A darker box or a fake egg shows her where to lay.", "bad", 5);
  } else if (state.dirtyEggs) {
    lab.toast("Every egg made it to a box, but some boxes had droppings in them from the night.", "bad", 5);
  } else {
    lab.toast(fav > 1 ? "Every egg in a box. Notice how most of them picked the same box." : "Every egg in a box.", "good", 4);
  }
  showNumbers();
}

async function playNight() {
  lab.clearLog();
  lab.setHour(19.5);
  const roost = coop.roosts[0];
  const n = Math.floor(roost.len / 0.75);
  const high = lab.values.height === "high";
  const slots = coop.nestSlots;
  lab.log(high ? "Dusk. The boxes are the highest spot in the coop." : "Dusk. Everyone heads for the roost.");
  const clock = lab.clockTo(22, 6);
  let inBoxes = 0;
  await Promise.all(
    state.hens.map(async (h, i) => {
      const u = h.userData;
      await lab.wait(i * 0.35);
      u.mode = "walk";
      // with boxes up high, the top hens in the pecking order take them
      const wantsBox = (high && i < Math.min(2, slots.length)) || (i >= n && i - n < slots.length);
      if (wantsBox) {
        const j = high ? i : i - n;
        const s = slots[j];
        await lab.moveTo(h, [frontOf(s), slotWorld(s).add(new THREE.Vector3(0, 0, 0.1))], 2.4);
        h.rotation.y = Math.PI;
        u.mode = "roost";
        u.fluff = 0.3;
        state.dirty.add(j);
        inBoxes++;
        return;
      }
      const k = high ? i - Math.min(2, slots.length) : i;
      const x = roost.x0 + 0.4 + Math.min(k, n - 1) * 0.75;
      if (k >= n) {
        await lab.moveTo(h, [new THREE.Vector3(x, inside.y, roost.z + 0.4)], 2);
        u.lie = 0.5;
        return;
      }
      await lab.moveTo(h, [new THREE.Vector3(x, inside.y, roost.z + 0.4), new THREE.Vector3(x, roost.y, roost.z - 0.1)], 2.4);
      h.rotation.y = 0;
      u.mode = "roost";
    })
  );
  await clock;
  // droppings in any box someone slept in
  state.dirty.forEach((j) => {
    const s = slots[j];
    if (s.group.userData.poop) return;
    const p = new THREE.Group();
    for (let k = 0; k < 5; k++) p.add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), mat(0x5b4a32)));
    p.children.forEach((c) => c.position.set(s.x + rand(-0.3, 0.3), s.y + 0.02, s.z + rand(-0.3, 0.3)));
    s.group.add(p);
    s.group.userData.poop = p;
  });
  if (inBoxes) {
    lab.log(`${inBoxes} hen${inBoxes > 1 ? "s" : ""} slept in the nest boxes and left droppings there.`, "bad");
    lab.toast(high ? "Hens sleep on the highest spot they can find. Boxes above the roost become beds, and eggs get dirty." : "The roost was full, so the extra hens slept in the boxes.", "bad", 5);
    if (high) lab.complete("high");
  } else {
    lab.log("Everyone slept on the roost. The boxes stayed clean.", "good");
    lab.toast("Everyone on the roost and the boxes stay clean, because they're lower than the roost.", "good");
  }
  showNumbers();
}

function reset() {
  lab.clearLog();
  buildBoxes();
  buildHens();
  lab.setHour(7);
  showNumbers();
  lab.resetView();
}

lab.values.boxes = 1;
lab.values.height = "low";
lab.values.curtains = false;
lab.values.fake = false;
lab.values.hens = 6;
buildBoxes();
buildHens();

lab.start({
  steps: [
    { id: "share", title: "Everyone's favorite", text: "Play a morning and watch hens line up for the same box." },
    { id: "toofew", title: "Too few boxes", text: "Get an egg laid on the floor because the line was too long." },
    { id: "enough", title: "Every egg in a box", text: "Give 6 or more hens a morning with clean eggs and none on the floor." },
    { id: "high", title: "Boxes up high", text: "Put the boxes above the roost and play the night." },
    { id: "pullet", title: "A young hen's first egg", text: "Get the young hen to lay in a box instead of a corner." },
  ],
  parts: [
    { key: "nests", name: "Nest boxes", text: "About 12 x 12 inches, with clean bedding. One box for every 3 to 4 hens covers the morning rush." },
    { key: "roost", name: "Roost", text: "The highest spot in the coop. Nest boxes go lower than this, or hens sleep in them." },
    { key: "floor", name: "Floor", text: "Floor eggs get stepped on, pecked or dirty. They usually mean too few boxes or a young hen who hasn't figured it out." },
    { key: "curtains", name: "Curtains", text: "A strip of cloth over the box front makes it dim inside. Hens like a dark, quiet spot to lay." },
  ],
  controls: [
    { type: "slider", key: "boxes", name: "Nest boxes", min: 1, max: 4, value: 1, format: (v) => String(v) },
    { type: "choice", key: "height", name: "Box height", value: "low", options: [{ value: "low", label: "Below the roost" }, { value: "high", label: "Above the roost" }] },
    { type: "toggle", key: "curtains", name: "Curtains", on: "Boxes are dark inside", off: "Boxes are bright", value: false },
    { type: "toggle", key: "fake", name: "Fake egg in each box", on: "Shows young hens where to lay", off: "Empty boxes", value: false },
    { type: "slider", key: "hens", name: "Hens", min: 2, max: 10, value: 6, format: (v) => String(v), note: (v) => `About ${Math.ceil(v / 4)} box${Math.ceil(v / 4) > 1 ? "es" : ""} for ${v} hens` },
  ],
  actions: [
    { id: "morningBtn", label: "Play a laying morning", run: playMorning },
    { id: "nightBtn", label: "Play the night", run: playNight },
  ],
  onControl(key) {
    if (key === "hens") buildHens();
    else buildBoxes();
    state.hens.forEach((h) => {
      h.userData.mode = "idle";
      h.userData.lie = 0;
      h.position.set(rand(inside.x0, inside.x1), inside.y, rand(inside.z0, inside.z1));
      wanderIn(h, inside);
    });
    showNumbers();
  },
  cutaway: (on) => coop.setCutaway(!on),
  cutawayLabel: "Show front wall",
  reset,
});
lab.hudLeft("07:00");
showNumbers();
