// Coop Lab lesson: "Dig, climb, reach, squeeze".
// One predator at a time, and the signs each one leaves the next morning.

import { createLab, THREE, rand, mat, box, ellipsoid, cyl } from "./engine.js";
import {
  makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeFeeder, setFeederLevel, makeEgg,
  makeRaccoon, makeFox, makeWeasel, makeHawk, makeSnake, makeRat, animatePredator,
} from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 21,
  view: { target: [1, 2.6, 0], radius: 27, theta: 0.42, phi: 1.12, minRadius: 5 },
});
const { scene } = lab;

const CX = -4; // coop position along x
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.5 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
const run = makeRun({ x0: -1, x1: 11, z0: -4, z1: 4, h: 6, roof: false, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const feeder = makeFeeder();
feeder.position.set(-2.6, 0, -1.2); // under the coop
scene.add(feeder);

const runBounds = run.bounds;
const o = coop.o;
const W = (x, y, z) => new THREE.Vector3(CX + x, y, z); // coop local to world

const PREDATORS = {
  raccoon: { name: "Raccoon", when: "night", make: makeRaccoon },
  fox: { name: "Fox", when: "dusk", make: makeFox },
  weasel: { name: "Weasel", when: "night", make: makeWeasel },
  hawk: { name: "Hawk", when: "day", make: makeHawk },
  snake: { name: "Snake", when: "night", make: makeSnake },
  rat: { name: "Rat", when: "night", make: makeRat },
};
const animals = {};
Object.entries(PREDATORS).forEach(([k, p]) => {
  animals[k] = p.make();
  scene.add(animals[k]);
});

const state = { hens: [], eggs: [], signs: [], lost: 0, eggsTaken: 0, mystery: null, solved: 0, last: null };
const HENS = 7;

/* ----- hens and eggs ----- */
function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  for (let i = 0; i < HENS; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    scene.add(h);
    state.hens.push(h);
  }
  state.lost = 0;
}

function roostSpot(i) {
  const r = coop.roosts[0];
  return W(r.x0 + 0.4 + i * 0.75, r.y, r.z - 0.1);
}

function henToRoost(h, i) {
  h.visible = true;
  h.position.copy(roostSpot(i));
  h.rotation.set(0, 0, 0);
  h.userData.mode = "roost";
  h.userData.lie = 0;
}

function henToRun(h) {
  h.visible = true;
  h.position.set(rand(runBounds.x0, runBounds.x1), 0, rand(runBounds.z0, runBounds.z1));
  h.rotation.set(0, rand(0, 6), 0);
  h.userData.lie = 0;
  wanderIn(h, runBounds);
}

function buildEggs() {
  state.eggs.forEach((e) => e.parent && e.parent.remove(e));
  state.eggs = [];
  coop.nestSlots.forEach((s, j) => {
    for (let k = 0; k < 2; k++) {
      const e = makeEgg(k ? 0xf2ece0 : 0xd9a777);
      e.position.set(s.x - 0.15 + k * 0.28, s.y + 0.04, s.z + 0.05);
      e.rotation.z = Math.PI / 2;
      s.group.add(e);
      state.eggs.push(e);
    }
  });
  state.eggsTaken = 0;
}

lab.onFrame((dt, t) => {
  state.hens.forEach((h) => updateHen(h, dt, t, runBounds));
  Object.values(animals).forEach((a) => animatePredator(a, t));
});

/* ----- signs left behind ----- */
function addSign(obj, key) {
  scene.add(obj);
  lab.tag(obj, key);
  state.signs.push(obj);
  return obj;
}
function clearSigns() {
  state.signs.forEach((s) => scene.remove(s));
  state.signs = [];
  Object.keys(lab.partObjects).forEach((k) => {
    if (SIGN_KEYS.includes(k)) delete lab.partObjects[k];
  });
}
function feathers(pos, color, n = 14, spread = 0.7) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const f = ellipsoid(0.07, 1, 0.25, 2.2, i % 3 ? color : 0xf2ece0, rand(-spread, spread), 0.03, rand(-spread, spread));
    f.rotation.y = rand(0, 6);
    g.add(f);
  }
  g.position.copy(pos);
  return g;
}
function hole(pos, r = 0.55) {
  const g = new THREE.Group();
  const pit = cyl(r, r * 0.8, 0.05, 0x2b2219, 0, 0.03, 0, 16);
  g.add(pit);
  for (let i = 0; i < 7; i++) g.add(ellipsoid(0.22, 1.4, 0.5, 1, 0x8a6f4b, Math.cos(i) * (r + 0.3), 0.05, Math.sin(i) * (r + 0.3) + 0.4, 0));
  g.position.copy(pos);
  return g;
}
function prints(from, to, color = 0x3d3026, size = 0.09) {
  const g = new THREE.Group();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1);
    const side = i % 2 ? 0.14 : -0.14;
    const p = ellipsoid(size, 1, 0.2, 1.3, color, 0, 0.02, 0, 0);
    p.position.lerpVectors(from, to, k);
    p.position.x += side * 0.5;
    p.position.y = from.y + 0.02 + (to.y - from.y) * k;
    g.add(p);
  }
  return g;
}
function shells(pos) {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const s = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(i % 2 ? 0xd9a777 : 0xf2ece0, { side: THREE.DoubleSide }));
    s.rotation.x = Math.PI + rand(-0.6, 0.6);
    s.position.set(rand(-0.35, 0.35), 0.08, rand(-0.35, 0.35));
    g.add(s);
  }
  g.position.copy(pos);
  return g;
}
function skin(pos) {
  const pts = [];
  for (let i = 0; i < 12; i++) pts.push(new THREE.Vector3(i * 0.2, 0.04, Math.sin(i * 0.8) * 0.3));
  const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.05, 6), mat(0xe6dcc0, { transparent: true, opacity: 0.85 }));
  m.position.copy(pos);
  return m;
}
function droppings(pos) {
  const g = new THREE.Group();
  for (let i = 0; i < 14; i++) g.add(ellipsoid(0.03, 1, 0.8, 2.2, 0x2f2a25, rand(-0.6, 0.6), 0.02, rand(-0.5, 0.5)));
  g.position.copy(pos);
  return g;
}
function gapMark(pos) {
  const m = box(0.9, 0.1, 0.08, 0x111111, pos.x, pos.y, pos.z);
  return m;
}

const SIGN_KEYS = ["feathers", "wire", "prints", "hole", "trail", "gap", "scattered", "openFeathers", "empty", "skin", "tunnel", "droppings", "shells", "missing"];

/* ----- each predator's night ----- */
const ROOST_EMPTY = (i) => {
  const h = state.hens[i];
  if (!h || !h.visible) return;
  lab.burst(h.position.clone().add(new THREE.Vector3(0, 0.5, 0)), h.userData.color, 18, 2.4, 0.1);
  h.visible = false;
  state.lost++;
};

const NIGHTS = {
  async raccoon(fast) {
    const a = animals.raccoon;
    const win = W(-o.w / 2 + 1.6, 0, o.d / 2 + 0.6);
    if (!fast) {
      a.visible = true;
      a.position.set(-12, 0, 9);
      await lab.moveTo(a, [new THREE.Vector3(-8, 0, 5), win], 3);
      // climb the wall and reach through the chicken wire
      await lab.tween(0.9, (k) => {
        a.position.y = k * 2.6;
        a.rotation.x = -k * 0.9;
      });
      await lab.faceTo(a, Math.PI, 0.3);
      lab.log("The raccoon climbed to the window. Chicken wire keeps hens in but small hands reach right through it.", "bad");
      for (let i = 0; i < 3; i++) {
        a.userData.head.position.z = 0.95;
        await lab.wait(0.35);
        a.userData.head.position.z = 0.78;
        await lab.wait(0.25);
      }
      ROOST_EMPTY(0);
      await lab.tween(0.6, (k) => (a.position.y = 2.6 * (1 - k)));
      a.rotation.x = 0;
      await lab.moveTo(a, [new THREE.Vector3(-12, 0, 9)], 3.5);
      a.visible = false;
    } else ROOST_EMPTY(0);
    addSign(feathers(W(-o.w / 2 + 1.6, 0.05, o.d / 2 + 0.4), state.hens[0].userData.color, 12, 0.4), "feathers");
    const wire = addSign(feathers(W(-o.w / 2 + 1.6, o.floorY + o.h * 0.62 - 0.5, o.d / 2 + 0.12), state.hens[0].userData.color, 6, 0.4), "wire");
    wire.rotation.x = Math.PI / 2;
    addSign(prints(new THREE.Vector3(-11, 0, 8), W(-o.w / 2 + 1.6, 0, o.d / 2 + 0.3), 0x3d3026, 0.08), "prints");
    return { lost: 1, eggs: 0 };
  },
  async fox(fast) {
    const a = animals.fox;
    const dig = new THREE.Vector3(6, 0, 4.7);
    const h = state.hens[1];
    if (!fast) {
      a.visible = true;
      a.position.set(16, 0, 12);
      await lab.moveTo(a, [new THREE.Vector3(9, 0, 8), dig], 4);
      await lab.faceTo(a, Math.PI, 0.3);
      lab.log("At dusk the fox started digging at the bottom of the run fence.", "bad");
      a.userData.digging = true;
      const pit = addSign(hole(new THREE.Vector3(6, 0, 4.2)), "hole");
      pit.scale.setScalar(0.1);
      await lab.tween(2.2, (k) => {
        pit.scale.setScalar(0.1 + 0.9 * k);
        if (Math.random() < 0.3) lab.burst(new THREE.Vector3(6, 0.2, 4.6), 0x8a6f4b, 3, 1.6, 0.08);
      });
      a.userData.digging = false;
      // under the fence and to the last hen still outside
      await lab.moveTo(a, [new THREE.Vector3(6, 0, 3), h.position.clone()], 5);
      lab.burst(h.position.clone().add(new THREE.Vector3(0, 0.5, 0)), h.userData.color, 16, 2.4, 0.1);
      h.userData.mode = "carried";
      a.add(h);
      h.position.set(0, 0.9, 1.0);
      h.rotation.set(0.3, 0, 0);
      await lab.moveTo(a, [new THREE.Vector3(6, 0, 3), new THREE.Vector3(6, 0, 5), new THREE.Vector3(10, 0, 9), new THREE.Vector3(18, 0, 14)], 5.5);
      a.remove(h);
      scene.add(h);
      a.visible = false;
    } else addSign(hole(new THREE.Vector3(6, 0, 4.2)), "hole");
    h.visible = false;
    state.lost++;
    addSign(feathers(new THREE.Vector3(7.5, 0.03, 6.5), h.userData.color, 10, 0.5), "trail");
    return { lost: 1, eggs: 0 };
  },
  async weasel(fast) {
    const a = animals.weasel;
    const gap = W(o.w / 2 - 1.2, o.floorY + o.h - 0.05, -o.d / 2 - 0.08);
    if (!fast) {
      a.visible = true;
      a.position.set(2, 0, -10);
      await lab.moveTo(a, [W(o.w / 2 - 1.2, 0, -o.d / 2 - 0.3)], 4);
      a.rotation.x = -Math.PI / 2;
      await lab.moveTo(a, [W(o.w / 2 - 1.2, o.floorY + o.h - 0.3, -o.d / 2 - 0.3)], 3, false);
      lab.log("The weasel climbed the back wall and slipped through a gap under the roof about an inch wide.", "bad");
      a.rotation.x = 0;
      await lab.moveTo(a, [gap.clone().setZ(-o.d / 2 + 0.3)], 1.5);
      a.visible = false;
      for (const i of [3, 4, 5]) {
        await lab.wait(0.5);
        ROOST_EMPTY(i);
      }
    } else [3, 4, 5].forEach(ROOST_EMPTY);
    addSign(gapMark(gap), "gap");
    addSign(feathers(W(0.6, o.floorY + 0.14, 0.2), 0x8a6f4b, 24, 1.6), "scattered");
    return { lost: 3, eggs: 0 };
  },
  async hawk(fast) {
    const a = animals.hawk;
    const h = state.hens[2];
    if (!fast) {
      a.visible = true;
      lab.log("Midday. The run has no cover on top, and hens are out in the open.");
      let ang = 0;
      await lab.tween(3, (k, lin) => {
        ang = lin * Math.PI * 3;
        a.position.set(5 + Math.cos(ang) * 9, 18, Math.sin(ang) * 9);
        a.rotation.y = -ang;
      });
      lab.log("The hawk dropped straight into the uncovered run.", "bad");
      a.userData.flap = 0.1;
      const from = a.position.clone();
      const to = h.position.clone().add(new THREE.Vector3(0, 0.7, 0));
      a.lookAt(to);
      await lab.tween(0.8, (k) => a.position.lerpVectors(from, to, k));
      // the rest of the flock runs for cover under the coop
      state.hens.forEach((o2, i) => {
        if (o2 !== h && o2.visible) {
          o2.userData.mode = "walk";
          lab.moveTo(o2, [W(rand(-2, 2), 0, rand(-1.4, 1.4))], 4);
        }
      });
      lab.burst(to, h.userData.color, 22, 2.8, 0.1);
      h.visible = false;
      a.userData.flap = 0.8;
      await lab.tween(1.4, (k) => a.position.set(to.x + k * 8, to.y + k * 16, to.z - k * 6));
      a.visible = false;
      a.rotation.set(0, 0, 0);
    } else h.visible = false;
    state.lost++;
    addSign(feathers(new THREE.Vector3(h.position.x, 0.03, h.position.z), h.userData.color, 26, 0.6), "openFeathers");
    return { lost: 1, eggs: 0 };
  },
  async snake(fast) {
    const a = animals.snake;
    const slot = coop.nestSlots[0];
    const inBox = W(slot.x, slot.y + 0.05, slot.z);
    if (!fast) {
      a.visible = true;
      a.userData.moving = true;
      a.position.set(-12, 0, -9);
      await lab.moveTo(a, [W(-o.w / 2 - 0.3, 0, -o.d / 2 - 0.3)], 2);
      a.rotation.x = -Math.PI / 2;
      await lab.moveTo(a, [W(-o.w / 2 - 0.3, o.floorY + 0.7, -o.d / 2 - 0.3)], 1.4, false);
      a.rotation.x = 0;
      lab.log("A rat snake slid up the coop and in through a gap by the nest boxes.", "bad");
      await lab.moveTo(a, [inBox], 1.4);
      await lab.wait(0.6);
    }
    state.eggs.slice(0, 4).forEach((e) => (e.visible = false));
    state.eggsTaken = 4;
    if (!fast) {
      lab.log("It swallowed the eggs whole. No shells, no mess.", "bad");
      await lab.moveTo(a, [W(-o.w / 2 - 0.3, o.floorY + 0.7, -o.d / 2 - 0.3), W(-o.w / 2 - 0.3, 0, -o.d / 2 - 0.3), new THREE.Vector3(-14, 0, -10)], 1.8);
      a.visible = false;
    }
    const box0 = coop.nestSlots[0].group;
    lab.tag(box0, "empty");
    addSign(skin(W(-o.w / 2 - 2.5, 0, -o.d / 2 - 1)), "skin");
    return { lost: 0, eggs: 4 };
  },
  async rat(fast) {
    const a = animals.rat;
    const tunnel = W(o.w / 2 - 1.5, 0, o.d / 2 + 0.7);
    if (!fast) {
      a.visible = true;
      a.position.set(-2, 0, 10);
      await lab.moveTo(a, [tunnel], 3);
      lab.log("A rat dug in beside the coop and came back to the feed all night.", "bad");
      for (let i = 0; i < 3; i++) {
        await lab.moveTo(a, [feeder.position.clone().add(new THREE.Vector3(0.6, 0, 0.4))], 3.5);
        await lab.wait(0.5);
        setFeederLevel(feeder, 0.7 - i * 0.2);
        await lab.moveTo(a, [tunnel], 3.5);
      }
      a.visible = false;
    }
    setFeederLevel(feeder, 0.2);
    state.eggs.slice(1, 2).forEach((e) => (e.visible = false));
    state.eggsTaken = 1;
    addSign(hole(tunnel, 0.22), "tunnel");
    addSign(droppings(feeder.position.clone().add(new THREE.Vector3(0.6, 0, 0.6))), "droppings");
    addSign(shells(W(-1.2, o.floorY + 0.12, -0.6)), "shells");
    return { lost: 0, eggs: 1 };
  },
};

/* ----- night and morning ----- */
function setScene(kind) {
  clearSigns();
  Object.values(animals).forEach((a) => {
    a.visible = false;
    a.rotation.set(0, 0, 0);
    a.position.y = 0;
  });
  buildHens();
  buildEggs();
  setFeederLevel(feeder, 0.9);
  coop.nestSlots.forEach((s) => delete s.group.userData.part);
  if (kind === "hawk") {
    lab.setHour(12.5);
    state.hens.forEach(henToRun);
  } else if (kind === "fox") {
    lab.setHour(19.8);
    state.hens.forEach((h, i) => (i === 1 ? henToRun(h) : henToRoost(h, i)));
  } else {
    lab.setHour(21);
    state.hens.forEach((h, i) => henToRoost(h, i));
  }
  coop.setDoor(kind === "fox" ? true : false);
}

function morningNumbers(res, kind) {
  lab.readout([
    { label: "Hens", value: `${HENS - res.lost} of ${HENS}`, tone: res.lost ? "bad" : "good" },
    { label: "Eggs missing", value: String(res.eggs), tone: res.eggs ? "bad" : "" },
    { label: "When", value: kind ? PREDATORS[kind].when : "?" },
  ]);
}

async function morning(res, kind, mystery) {
  const t = kind === "hawk" ? 15 : 7;
  if (kind === "hawk") {
    await lab.clockTo(t, mystery ? 0.01 : 2);
  } else {
    if (!mystery) await lab.clockTo(24 + 6.5, 3);
    lab.setHour(7);
  }
  coop.setDoor(true);
  state.hens.forEach((h) => {
    if (h.visible) henToRun(h);
  });
  morningNumbers(res, mystery ? null : kind);
  lab.flyTo({ target: [0, 1.5, 1], radius: 22, theta: 0.5, phi: 1.0 });
}

async function playNight() {
  const kind = lab.values.predator;
  state.mystery = null;
  lab.clearLog();
  setScene(kind);
  lab.resetView();
  lab.readout([]);
  lab.log(kind === "hawk" ? `Daytime, with a ${PREDATORS[kind].name.toLowerCase()} overhead.` : `Night falls. Tonight's visitor is a ${PREDATORS[kind].name.toLowerCase()}.`);
  const res = await NIGHTS[kind](false);
  await morning(res, kind, false);
  const sum = { raccoon: "One hen gone, feathers stuck in the wire, and muddy prints up to the window.", fox: "One hen gone with no body, a hole under the fence and a trail of feathers leading away.", weasel: "Several birds lost at once, feathers everywhere inside, and only a tiny gap to show for it.", hawk: "One hen gone in broad daylight, with a pile of feathers out in the open run.", snake: "Eggs gone with no shells left behind, and a shed skin nearby.", rat: "Feed gone, droppings by the feeder, eggshells inside and a small tunnel by the coop." }[kind];
  lab.log(`Morning signs: ${sum}`, "bad");
  lab.toast(sum, "bad", 5);
  state.last = kind;
  if (["raccoon", "fox", "weasel"].includes(kind)) {
    state.seenNight = state.seenNight ?? new Set();
    state.seenNight.add(kind);
    if (state.seenNight.size >= 3) lab.complete("night");
  }
  if (kind === "hawk") lab.complete("day");
  if (kind === "snake" || kind === "rat") {
    state.seenEggs = state.seenEggs ?? new Set();
    state.seenEggs.add(kind);
    if (state.seenEggs.size >= 2) lab.complete("eggs");
  }
}

async function playMystery() {
  const kinds = Object.keys(PREDATORS).filter((k) => k !== state.mystery && k !== state.last);
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  state.mystery = kind;
  state.last = kind;
  lab.clearLog();
  setScene(kind);
  const res = await NIGHTS[kind](true);
  await morning(res, kind, true);
  lab.set("guess", "none", false);
  lab.log(kind === "hawk" ? "Afternoon. Something happened while you were out. Look around for signs." : "Morning. Something visited last night. Look around for signs.");
  lab.toast("Who was it? Pick your answer under Your guess.", "", 4);
}

function checkGuess(g) {
  if (!state.mystery || g === "none") return;
  const right = g === state.mystery;
  const hints = {
    raccoon: "Feathers stuck in the wire and handprints point to something that reaches.",
    fox: "A hole under the fence and one bird carried off points to a digger.",
    weasel: "Several birds at once through a tiny gap points to something small and slim.",
    hawk: "It happened in daylight, out in the open.",
    snake: "Eggs gone without a single shell means they were swallowed whole.",
    rat: "Eaten feed, droppings and shell bits point to something small that comes back nightly.",
  };
  if (right) {
    state.solved++;
    lab.log(`Right, it was a ${PREDATORS[g].name.toLowerCase()}.`, "good");
    lab.toast(`Right, it was a ${PREDATORS[g].name.toLowerCase()}. ${hints[g]}`, "good", 5);
    lab.complete("mystery");
    if (state.solved >= 3) lab.complete("three");
    state.mystery = null;
  } else {
    lab.log(`Not a ${PREDATORS[g].name.toLowerCase()}. Look again.`, "bad");
    lab.toast(`Probably not. Hint: ${hints[state.mystery]}`, "bad", 5);
  }
  return right;
}

function reset() {
  state.mystery = null;
  lab.clearLog();
  setScene(lab.values.predator);
  lab.readout([]);
  lab.resetView();
}

buildHens();
buildEggs();

const SIGN_PARTS = [
  { key: "feathers", name: "Feathers under the window", text: "Feathers on the ground right under a window or by the run wire mean something grabbed through the opening. Classic raccoon." },
  { key: "wire", name: "Feathers in the wire", text: "Feathers caught in chicken wire. Raccoons reach through 1-inch openings. Half-inch hardware cloth stops them." },
  { key: "prints", name: "Handprints", text: "Raccoon tracks look like small human hands. They climb, open latches and reach." },
  { key: "hole", name: "Hole under the fence", text: "Fresh digging at the base of the run. Foxes, dogs and skunks dig. A wire apron 12 to 24 inches wide stops them." },
  { key: "trail", name: "Feather trail", text: "One bird gone and no body, with feathers leading away. A fox carries its meal off." },
  { key: "gap", name: "Gap under the roof", text: "A gap of about an inch is enough for a weasel or mink. Cover every gap and vent with half-inch hardware cloth." },
  { key: "scattered", name: "Feathers everywhere inside", text: "Several birds hurt or lost in one night, inside a closed coop. Weasels and mink get in through small gaps." },
  { key: "openFeathers", name: "Feather pile in the open", text: "A pile of feathers in an open run, in daylight. Hawks pluck where they land. Netting or a covered run stops them." },
  { key: "empty", name: "Empty nest box", text: "Eggs gone with no shells or yolk left. Snakes swallow eggs whole." },
  { key: "skin", name: "Shed skin", text: "A shed snake skin near the coop means a snake is using it as a hunting spot." },
  { key: "tunnel", name: "Small tunnel", text: "A small burrow by the coop. Rats tunnel in for feed and eggs. Bury hardware cloth along the walls." },
  { key: "droppings", name: "Rat droppings", text: "Small dark droppings by the feeder. Store feed in a metal can and take feeders in at night." },
  { key: "shells", name: "Eggshell bits", text: "Eggs broken and eaten inside the coop. Rats, skunks and raccoons eat eggs this way." },
];

lab.start({
  steps: [
    { id: "night", title: "Night visitors", text: "Watch a raccoon, a fox and a weasel and see how each gets in." },
    { id: "day", title: "A daytime visitor", text: "Watch the hawk. It doesn't wait for dark." },
    { id: "eggs", title: "Egg thieves", text: "Watch a snake and a rat. They come for eggs and feed." },
    { id: "mystery", title: "Name the culprit", text: "Play a mystery morning and pick the right predator from the signs." },
    { id: "three", title: "Three in a row", text: "Solve three mystery mornings." },
  ],
  parts: SIGN_PARTS,
  controls: [
    {
      type: "choice", key: "predator", name: "Visitor", value: "raccoon",
      options: Object.entries(PREDATORS).map(([value, p]) => ({ value, label: p.name })),
    },
    {
      type: "choice", key: "guess", name: "Your guess", value: "none", live: true, note: () => "For a mystery morning",
      options: [{ value: "none", label: "Not sure" }, ...Object.entries(PREDATORS).map(([value, p]) => ({ value, label: p.name }))],
    },
  ],
  actions: [
    { id: "playBtn", label: "Play the night", run: playNight },
    { id: "mysteryBtn", label: "Mystery morning", run: playMystery },
  ],
  onControl(key, v) {
    if (key === "guess") checkGuess(v);
    else if (key === "predator") {
      state.mystery = null;
      setScene(v);
      lab.readout([]);
      lab.clearLog();
      document.getElementById("playBtn").textContent = v === "hawk" ? "Play the day" : "Play the night";
    }
  },
  reset,
});
setScene("raccoon");
lab.hudRight("");
