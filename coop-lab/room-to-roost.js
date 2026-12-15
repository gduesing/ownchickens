// Coop Lab lesson: "Room to roost".
// Pick a coop and a run, add hens, and see where crowding shows up.

import { createLab, THREE, rand } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun } from "./models.js";

const COOPS = {
  small: { w: 4, d: 3, bars: [{ y: 1.9, z: 0.5, len: 3 }], nests: 1, label: "3 x 4 ft" },
  medium: { w: 6, d: 4, bars: [{ y: 2.1, z: 0.8, len: 5 }], nests: 2, label: "4 x 6 ft" },
  large: { w: 8, d: 6, bars: [{ y: 2.3, z: 1.6, len: 7 }, { y: 1.7, z: 0.2, len: 7 }], nests: 3, label: "6 x 8 ft" },
};
const RUNS = {
  small: { l: 8, d: 4, label: "4 x 8 ft" },
  medium: { l: 10, d: 6, label: "6 x 10 ft" },
  large: { l: 12, d: 10, label: "10 x 12 ft" },
};
const SPACING = 0.75; // 9 inches of roost per hen

const lab = createLab({
  env: "yard",
  hour: 17,
  view: { target: [1.5, 2.4, 0], radius: 27, theta: 0.5, phi: 1.08, minRadius: 5 },
});
const { scene } = lab;

const state = { coop: null, run: null, hens: [], night: null };

function build() {
  if (state.coop) scene.remove(state.coop.group);
  if (state.run) scene.remove(state.run.group);
  const c = COOPS[lab.values.coop];
  const r = RUNS[lab.values.run];
  state.coop = makeCoop({ w: c.w, d: c.d, h: 4, floorY: 2, x: -c.w / 2, z: 0, roosts: c.bars, nests: { count: c.nests, y: 0.45 } });
  scene.add(state.coop.group);
  const gap = Math.min(c.d, r.d) / 2;
  state.run = makeRun({ x0: 0, x1: r.l, z0: -r.d / 2, z1: r.d / 2, h: 6, gapLeft: [-gap, gap] });
  scene.add(state.run.group);
  state.coop.group.updateMatrixWorld(true);
  const P = state.coop.parts;
  lab.tag(P.roost, "roost");
  lab.tag(P.bedding, "floor");
  lab.tag(P.nests, "nests");
  lab.tag(state.run.floor, "run");
  lab.tag(P.popdoor, "popdoor");
  state.coop.setCutaway(lab.state.cutaway ?? false);
}

function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  const n = lab.values.hens;
  const b = state.run.bounds;
  for (let i = 0; i < n; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(rand(b.x0, b.x1), 0, rand(b.z0, b.z1));
    h.rotation.y = rand(0, 6);
    scene.add(h);
    wanderIn(h, b);
    state.hens.push(h);
  }
  lab.hudLeft(`${n} hen${n === 1 ? "" : "s"}`);
}

function numbers() {
  const c = COOPS[lab.values.coop];
  const r = RUNS[lab.values.run];
  const n = lab.values.hens;
  const coopFt = (c.w * c.d) / n;
  const runFt = (r.l * r.d) / n;
  const roostIn = (c.bars.reduce((s, b) => s + b.len, 0) * 12) / n;
  return { coopFt, runFt, roostIn, ok: coopFt >= 4 && runFt >= 10 && roostIn >= 8 };
}

function showNumbers() {
  const { coopFt, runFt, roostIn } = numbers();
  lab.readout([
    { label: "Coop per hen", value: `${coopFt.toFixed(1)} sq ft`, tone: coopFt < 4 ? "bad" : "good" },
    { label: "Run per hen", value: `${runFt.toFixed(1)} sq ft`, tone: runFt < 10 ? "bad" : "good" },
    { label: "Roost per hen", value: `${Math.round(roostIn)} in`, tone: roostIn < 8 ? "bad" : "good" },
  ]);
}

lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, state.run.bounds)));

/* ----- play ----- */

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
    spots.push({ kind: "floor", p: new THREE.Vector3(gx - o.w / 2 + 0.6 + col * 0.8, o.floorY + 0.12, o.d / 2 - 0.6 - row * 0.8) });
  }
  return spots;
}

async function playNight() {
  const coop = state.coop;
  const gx = coop.group.position.x;
  const P = coop.parts;
  const top = P.rampTop.clone().add(new THREE.Vector3(gx, 0, 0));
  const bottom = P.rampBottom.clone().add(new THREE.Vector3(gx, 0, 0));
  const inside = new THREE.Vector3(gx + coop.o.w / 2 - 0.7, coop.o.floorY + 0.1, 0);
  lab.clearLog();
  lab.setHour(17.5);
  coop.setDoor(true);
  lab.setCutaway(true);
  lab.flyTo({ target: [gx, 3.2, 0], radius: 16, theta: 0.25, phi: 1.12 });
  lab.log("Dusk. The hens head inside to roost.");
  const spots = sleepSpots();
  const order = [...state.hens].sort((a, b) => a.position.distanceTo(bottom) - b.position.distanceTo(bottom));
  const clock = lab.clockTo(21, 5 + order.length * 0.4);
  const walks = order.map(async (h, i) => {
    const s = spots[i];
    h.userData.mode = "walk";
    await lab.wait(i * 0.4);
    await lab.moveTo(h, [bottom, top, inside], 2.4);
    await lab.moveTo(h, [s.p], 3.2);
    h.userData.mode = s.kind === "roost" ? "roost" : "idle";
    h.rotation.y = s.kind === "floor" ? rand(0, 6) : 0;
    if (s.kind !== "roost") {
      h.userData.fluff = 0.4;
      h.userData.lie = 0.5;
    }
    return s.kind;
  });
  const kinds = await Promise.all(walks);
  await clock;
  coop.setDoor(false);
  const onRoost = kinds.filter((k) => k === "roost").length;
  const inNest = kinds.filter((k) => k === "nest").length;
  const onFloor = kinds.filter((k) => k === "floor").length;
  lab.log(`${onRoost} on the roost${inNest ? `, ${inNest} in a nest box` : ""}${onFloor ? `, ${onFloor} on the floor` : ""}.`, inNest + onFloor ? "bad" : "good");
  if (inNest + onFloor) {
    lab.hudRight(`${inNest + onFloor} with no room on the roost`, "bad");
    lab.toast(
      inNest
        ? "The roost ran out of room. Hens sleeping in the nest boxes leave droppings where eggs get laid."
        : "The roost ran out of room, so the lowest hens in the pecking order sleep on the floor.",
      "bad",
      5
    );
    lab.complete("floor");
  } else {
    lab.hudRight("Everyone on the roost", "");
    lab.toast("Everyone found a spot on the roost.", "good");
  }
  await lab.wait(2.2);
  lab.setCutaway(false);
  return { onFloor: onFloor + inNest };
}

async function playMorning() {
  const coop = state.coop;
  const gx = coop.group.position.x;
  const P = coop.parts;
  const top = P.rampTop.clone().add(new THREE.Vector3(gx, 0, 0));
  const bottom = P.rampBottom.clone().add(new THREE.Vector3(gx, 0, 0));
  const inside = new THREE.Vector3(gx + coop.o.w / 2 - 0.7, coop.o.floorY + 0.1, 0);
  lab.setHour(6.5);
  coop.setDoor(true);
  lab.hudRight("");
  lab.log("Morning. Door open, everyone out to the run.");
  lab.resetView();
  const b = state.run.bounds;
  await Promise.all(
    state.hens.map(async (h, i) => {
      await lab.wait(i * 0.3);
      h.userData.mode = "walk";
      h.userData.fluff = 0;
      h.userData.lie = 0;
      await lab.moveTo(h, [inside, top, bottom], 2.6);
      await lab.moveTo(h, [new THREE.Vector3(rand(b.x0, b.x1), 0, rand(b.z0, b.z1))], 2.4);
      wanderIn(h, b);
    })
  );
  const { runFt } = numbers();
  const clock = lab.clockTo(11, 9);
  let pecks = 0;
  if (runFt < 10 && state.hens.length > 1) {
    const rounds = runFt < 6 ? 6 : 3;
    for (let k = 0; k < rounds; k++) {
      await lab.wait(1.1);
      const victim = state.hens[state.hens.length - 1];
      const bully = state.hens[k % (state.hens.length - 1)];
      bully.userData.mode = "walk";
      await lab.moveTo(bully, [victim.position.clone().add(new THREE.Vector3(0.6, 0, 0))], 4);
      bully.userData.head.rotation.x = 0.9;
      lab.burst(victim.position.clone().add(new THREE.Vector3(0, 0.8, 0)), victim.userData.color, 8, 1.4, 0.1);
      pecks++;
      await lab.wait(0.2);
      wanderIn(bully, b);
      victim.userData.target.set(b.x1, 0, rand(b.z0, b.z1));
    }
    lab.log(`Not enough room in the run: ${pecks} pecking fights, mostly at the same hen.`, "bad");
    lab.hudRight("Feather pecking", "bad");
    lab.toast("Bored, crowded hens peck at each other, and the hen at the bottom of the pecking order gets the worst of it.", "bad", 5);
    lab.complete("peck");
  } else {
    lab.log("Plenty of room to scratch and dust-bathe. No fights.", "good");
  }
  await clock;
  return { pecks };
}

async function play() {
  const night = await playNight();
  const morning = await playMorning();
  const n = numbers();
  const clean = night.onFloor === 0 && morning.pecks === 0 && n.ok;
  const hens = lab.values.hens;
  if (clean) {
    if (hens === 6) lab.complete("right");
    if (hens === 8) lab.complete("eight");
    if (hens === 12) lab.complete("twelve");
    lab.toast(`${hens} hens fit this setup with room to spare.`, "good");
  } else if (!n.ok && night.onFloor === 0 && morning.pecks === 0) {
    lab.toast("No trouble today, but the numbers are tight. Crowding usually shows up in winter, when they're stuck inside.", "", 5);
  }
}

function reset() {
  lab.clearLog();
  lab.hudRight("");
  lab.setHour(17);
  build();
  buildHens();
  showNumbers();
  lab.setCutaway(false);
  lab.resetView();
}

lab.values.coop = "medium";
lab.values.run = "medium";
lab.values.hens = 4;
build();
buildHens();

lab.start({
  steps: [
    { id: "right", title: "Six that fit", text: "Find a setup where 6 hens all sleep on the roost and get along in the run." },
    { id: "floor", title: "Out of roost", text: "Add hens until someone has to sleep on the floor or in a nest box." },
    { id: "peck", title: "Crowded run", text: "Make the run too small and watch feather pecking start." },
    { id: "eight", title: "Room for eight", text: "Find a coop and run that work for 8 hens." },
    { id: "twelve", title: "A dozen hens", text: "Fit 12 hens with every number in the green." },
  ],
  parts: [
    { key: "roost", name: "Roost", text: "Each hen needs 8 to 10 inches of bar. They pack tighter in winter and spread out in summer. Two bars at different heights add room, as long as they aren't stacked right over each other." },
    { key: "floor", name: "Coop floor", text: "About 4 sq ft per standard hen. Hens stuck inside on snowy or rainy days need that room most." },
    { key: "nests", name: "Nest boxes", text: "When the roost is full, the lowest hens often sleep in the nest boxes, and the boxes fill with droppings." },
    { key: "run", name: "Run", text: "About 10 sq ft per hen. More room means less boredom and less pecking." },
    { key: "popdoor", name: "Pop door", text: "Everyone goes in at dusk. Count heads before you close it." },
  ],
  controls: [
    { type: "choice", key: "coop", name: "Coop", value: "medium", options: Object.entries(COOPS).map(([k, c]) => ({ value: k, label: c.label })), note: (v) => `${COOPS[v].w * COOPS[v].d} sq ft floor, ${COOPS[v].bars.reduce((s, b) => s + b.len, 0)} ft of roost` },
    { type: "choice", key: "run", name: "Run", value: "medium", options: Object.entries(RUNS).map(([k, r]) => ({ value: k, label: r.label })), note: (v) => `${RUNS[v].l * RUNS[v].d} sq ft` },
    { type: "slider", key: "hens", name: "Hens", min: 1, max: 12, step: 1, value: 4, format: (v) => String(v) },
  ],
  actions: [{ id: "playBtn", label: "Play a night and a morning", run: play }],
  onControl(key) {
    if (key === "coop" || key === "run") build();
    buildHens();
    showNumbers();
    lab.hudRight("");
  },
  cutaway: (on) => {
    lab.state.cutaway = on;
    state.coop.setCutaway(on);
  },
  reset,
});
showNumbers();
