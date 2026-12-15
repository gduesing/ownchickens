// Coop Lab lesson: "Too hot in the run".
// Play a hot afternoon, watch for panting and wings held out, and find what keeps hens comfortable.

import { createLab, THREE, rand, clamp, box, cyl, ownMat } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeRun, makeWaterer, setCombColor } from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 12,
  view: { target: [5, 1.5, 0], radius: 22, theta: 0.35, phi: 1.05, minRadius: 3 },
});
const { scene } = lab;

const run = makeRun({ x0: -1, x1: 11, z0: -4, z1: 4, h: 6 });
scene.add(run.group);

// shade cloth over half the run
const cloth = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 8.2), ownMat(0x2f4a2c, { transparent: true, opacity: 0.82, side: THREE.DoubleSide }));
cloth.rotation.x = -Math.PI / 2;
cloth.position.set(2, 6.15, 0);
scene.add(cloth);
const clothShadow = new THREE.Mesh(new THREE.PlaneGeometry(6, 8), ownMat(0x000000, { transparent: true, opacity: 0.22 }));
clothShadow.rotation.x = -Math.PI / 2;
clothShadow.position.set(2, 0.03, 0);
clothShadow.userData.noPick = true;
scene.add(clothShadow);
// a small lean-to in one corner, always there
const leanTo = new THREE.Group();
leanTo.add(box(2.4, 0.1, 2.4, 0x9a7650, 9.6, 2.2, -2.6));
[[8.5, -1.5], [10.7, -1.5], [8.5, -3.7], [10.7, -3.7]].forEach(([x, z]) => leanTo.add(box(0.15, 2.2, 0.15, 0x6e5236, x, 1.1, z)));
const leanShadow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 2.4), ownMat(0x000000, { transparent: true, opacity: 0.25 }));
leanShadow.rotation.x = -Math.PI / 2;
leanShadow.position.set(9.6, 0.03, -2.6);
leanShadow.userData.noPick = true;
leanTo.add(leanShadow);
scene.add(leanTo);

const waterer = makeWaterer();
scene.add(waterer);
const treat = new THREE.Group();
treat.add(cyl(0.6, 0.55, 0.12, 0x8c8c8c, 0, 0.06, 0, 20));
const block = box(0.7, 0.45, 0.5, 0xd9f0f7, 0, 0.35, 0);
block.material = ownMat(0xd9f0f7, { transparent: true, opacity: 0.85, roughness: 0.1 });
treat.add(block);
treat.add(box(0.12, 0.12, 0.12, 0xc0392b, 0.15, 0.4, 0.1));
treat.add(box(0.1, 0.1, 0.1, 0x6a3d9a, -0.2, 0.45, -0.05));
scene.add(treat);
const fan = new THREE.Group();
fan.add(box(1.1, 1.1, 0.25, 0xdedad2, 0, 0.75, 0));
fan.add(cyl(0.42, 0.42, 0.05, 0x333333, 0, 0.75, 0.14, 20));
fan.children[1].rotation.x = Math.PI / 2;
fan.position.set(-0.5, 0, -3.3);
fan.rotation.y = 0.6;
scene.add(fan);

lab.tag(cloth, "shade");
lab.tag(waterer, "water");
lab.tag(treat, "treat");
lab.tag(fan, "fan");
lab.tag(leanTo, "leanto");

const SUN = { x0: 5.6, x1: 10.4, z0: 0, z1: 3.4, y: 0 };
const CLOTH = { x0: -0.4, x1: 4.6, z0: -3.4, z1: 3.4, y: 0 };
const LEAN = { x0: 8.8, x1: 10.4, z0: -3.4, z1: -1.8, y: 0 };
const ALL = run.bounds;

const state = { hens: [], temp: 85, playing: false, hour: 12 };
const TEMPS = { warm: 90, hot: 98, scorching: 105 };

function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  for (let i = 0; i < 6; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(rand(ALL.x0, ALL.x1), 0, rand(ALL.z0, ALL.z1));
    h.userData.stress = 0;
    h.userData.spot = null;
    wanderIn(h, ALL);
    scene.add(h);
    state.hens.push(h);
  }
}

const inBox = (p, b) => p.x >= b.x0 - 0.3 && p.x <= b.x1 + 0.3 && p.z >= b.z0 - 0.3 && p.z <= b.z1 + 0.3;
const inShade = (h) => (lab.values.shade && inBox(h.position, CLOTH)) || inBox(h.position, LEAN);

function place() {
  const shade = lab.values.shade;
  cloth.visible = shade;
  clothShadow.visible = shade;
  const w = lab.values.water;
  if (w) waterer.position.set(shade ? 2.5 : 9.6, 0, shade ? -1.5 : -2.6);
  else waterer.position.set(8, 0, 2.6);
  treat.visible = lab.values.treat;
  treat.position.set(shade ? 1 : 9.9, 0, shade ? 1.5 : -3.3);
  block.scale.setScalar(1);
  fan.visible = lab.values.fan;
  fan.position.set(shade ? -0.5 : 8.2, 0, shade ? -3.3 : -3.6);
}

// shade spots for hens that look for relief
function seekShade(h, i) {
  const shade = lab.values.shade;
  const leanTaken = state.hens.filter((o) => o.userData.spot === "lean").length;
  if (shade) {
    h.userData.spot = "cloth";
    wanderIn(h, CLOTH);
  } else if (leanTaken < 2 || h.userData.spot === "lean") {
    h.userData.spot = "lean";
    wanderIn(h, LEAN);
  } else {
    h.userData.spot = "sun";
    wanderIn(h, SUN);
  }
}

const tempAt = (hour, max) => max - Math.abs(hour - 16) * 2.6;
const treatOn = (hour) => lab.values.treat && hour >= 15 && hour < 17.2;

function feels(h, hour) {
  let t = state.temp;
  if (inShade(h)) t -= 10;
  if (lab.values.water) t -= inBox(waterer.position, lab.values.shade ? CLOTH : LEAN) ? 4 : 1;
  if (treatOn(hour) && (inShade(h) || !lab.values.shade)) t -= 4;
  if (lab.values.fan && inShade(h)) t -= 4;
  return t;
}

const pale = new THREE.Color(0xe7a8a0);
const red = new THREE.Color(0xc0392b);
const tmpC = new THREE.Color();

lab.onFrame((dt, t) => {
  state.hens.forEach((h) => {
    const u = h.userData;
    // a hen lying down in the heat doesn't wander
    if (u.lie > 0.5 && u.mode === "wander") u.pause = 1;
    updateHen(h, dt, t, u.spot === "cloth" ? CLOTH : u.spot === "lean" ? LEAN : u.spot === "sun" ? SUN : ALL);
  });
  if (fan.visible) fan.children[1].rotation.y += dt * 20;
});

function setStress(h, s) {
  const u = h.userData;
  u.stress = s;
  u.pant = clamp((s - 0.15) / 0.3, 0, 1);
  u.wingsOut = clamp((s - 0.5) / 0.25, 0, 1);
  u.lie = s > 0.9 ? 0.6 : 0;
  setCombColor(h, tmpC.copy(red).lerp(pale, clamp((s - 0.85) / 0.25, 0, 1)));
}
function counts() {
  const pant = state.hens.filter((h) => h.userData.stress > 0.25).length;
  const wings = state.hens.filter((h) => h.userData.stress > 0.6).length;
  const trouble = state.hens.filter((h) => h.userData.stress > 0.9).length;
  return { pant, wings, trouble };
}
function show() {
  const c = counts();
  lab.readout([
    { label: "Air temperature", value: `${Math.round(state.temp)}°F`, tone: state.temp >= 95 ? "bad" : "" },
    { label: "Panting", value: `${c.pant} of 6`, tone: c.pant ? "bad" : "good" },
    { label: "Wings held out", value: `${c.wings} of 6`, tone: c.wings ? "bad" : "good" },
    { label: "In trouble", value: `${c.trouble} of 6`, tone: c.trouble ? "bad" : "good" },
  ]);
  lab.hudRight(c.trouble ? `${c.trouble} hen${c.trouble > 1 ? "s" : ""} in trouble` : "", "bad");
}

async function playAfternoon() {
  lab.clearLog();
  lab.resetView();
  place();
  const max = TEMPS[lab.values.temp];
  state.hens.forEach((h) => {
    setStress(h, 0);
    h.userData.spot = null;
    wanderIn(h, ALL);
  });
  lab.log(`Noon. The high today is ${max}°F.`);
  let worst = { pant: 0, wings: 0, trouble: 0 };
  const said = new Set();
  let last = 0;
  await lab.tween(11, (k, lin) => {
    const a = clamp((lin - last) * 6, 0, 1);
    last = lin;
    const hour = 12 + lin * 6.5;
    lab.setHour(hour);
    state.temp = tempAt(hour, max);
    if (treatOn(hour)) block.scale.setScalar(clamp(1 - (hour - 15) / 2.4, 0.15, 1));
    state.hens.forEach((h, i) => {
      // once it gets warm, hens head for shade
      if (state.temp > 85 && !h.userData.spot) seekShade(h, i);
      const target = clamp((feels(h, hour) - 80) / 20, 0, 1.3);
      // stress builds and eases over about an hour
      h.userData.stress += (target - h.userData.stress) * a;
      setStress(h, h.userData.stress);
    });
    const c = counts();
    worst = { pant: Math.max(worst.pant, c.pant), wings: Math.max(worst.wings, c.wings), trouble: Math.max(worst.trouble, c.trouble) };
    if (c.pant && !said.has("pant")) {
      said.add("pant");
      lab.log("Beaks open, breathing fast. Hens can't sweat, so panting is how they cool off.", "bad");
    }
    if (c.wings && !said.has("wings")) {
      said.add("wings");
      lab.log("Wings held away from the body to let heat off. Time to do something.", "bad");
    }
    if (c.trouble && !said.has("trouble")) {
      said.add("trouble");
      lab.log("A hen is lying down with a pale comb. She's in trouble: move her to shade and cool her legs and feet in cool water.", "bad");
    }
    if (treatOn(hour) && !said.has("treat")) {
      said.add("treat");
      lab.log("3 PM. You set out a pan of ice with frozen fruit in it. The hens crowd around it.", "good");
    }
    show();
  });
  lab.log("Evening. It's cooling off.");
  if (worst.pant) lab.complete("pant");
  if (worst.wings) lab.complete("wings");
  if (worst.trouble) {
    lab.toast("At this heat, shade alone isn't enough. Add cool water in the shade, a frozen treat and moving air.", "bad", 6);
    lab.complete("trouble");
  } else if (!worst.wings) {
    lab.toast(worst.pant ? "A little panting is normal on a hot day. Nobody held their wings out." : "Comfortable all afternoon.", "good", 5);
    if (max >= TEMPS.hot) lab.complete("cool");
    if (max >= TEMPS.scorching) lab.complete("scorching");
  } else {
    lab.toast("Wings out means she's working hard to shed heat. Give them more shade and cool water.", "bad", 5);
  }
  show();
}

function reset() {
  lab.clearLog();
  place();
  lab.setHour(12);
  state.temp = tempAt(12, TEMPS[lab.values.temp]);
  state.hens.forEach((h) => {
    setStress(h, 0);
    h.userData.spot = null;
    h.position.set(rand(ALL.x0, ALL.x1), 0, rand(ALL.z0, ALL.z1));
    wanderIn(h, ALL);
  });
  show();
  lab.resetView();
}

buildHens();

lab.start({
  steps: [
    { id: "pant", title: "Panting", text: "Play a hot afternoon and watch for the first sign." },
    { id: "wings", title: "Wings held out", text: "Let it get hot enough that hens hold their wings away from their bodies." },
    { id: "trouble", title: "A hen in trouble", text: "See what happens at 105°F with nothing added." },
    { id: "cool", title: "Keep them cool", text: "Get through a 98°F afternoon with no wings held out." },
    { id: "scorching", title: "A scorcher", text: "Do the same at 105°F." },
  ],
  parts: [
    { key: "shade", name: "Shade cloth", text: "Covers half the run and drops the temperature underneath by about 10°F. The biggest single help." },
    { key: "leanto", name: "Corner shelter", text: "A small roof in one corner. It only shades two hens, so the rest stand in the sun." },
    { key: "water", name: "Waterer", text: "Cool water in the shade. Water left in the sun gets warm and hens drink less of it. Cool, not ice-cold." },
    { key: "treat", name: "Frozen treat", text: "A pan of ice with frozen fruit or greens. Something cool to peck at the hottest time of day." },
    { key: "fan", name: "Fan", text: "Moving air helps a lot. Keep cords and plugs out of the hens' reach and away from water." },
    { key: "signs", name: "Signs of heat stress", text: "Panting first, then wings held out, then lethargy and a pale comb. A hen lying down in the heat needs shade and cool water on her legs right away." },
  ],
  controls: [
    { type: "choice", key: "temp", name: "Today's high", value: "hot", options: [{ value: "warm", label: "90°F" }, { value: "hot", label: "98°F" }, { value: "scorching", label: "105°F" }] },
    { type: "toggle", key: "shade", name: "Shade cloth", on: "Over half the run", off: "None", value: false },
    { type: "toggle", key: "water", name: "Water in the shade", on: "Cool water in the shade", off: "Waterer in the sun", value: false },
    { type: "toggle", key: "treat", name: "Frozen treat", on: "At 3 PM", off: "None", value: false },
    { type: "toggle", key: "fan", name: "Fan", on: "Blowing through the shade", off: "Off", value: false },
  ],
  actions: [{ id: "playBtn", label: "Play a hot afternoon", run: playAfternoon }],
  onControl() {
    place();
    state.temp = tempAt(12, TEMPS[lab.values.temp]);
    show();
  },
  reset,
});
place();
state.temp = tempAt(12, TEMPS.hot);
show();
