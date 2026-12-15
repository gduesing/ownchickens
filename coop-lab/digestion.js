// Coop Lab lesson: "From feed to gizzard".
// Follow one mouthful through a see-through hen.

import { createLab, THREE, rand, clamp, ellipsoid, cyl, ownMat, tube } from "./engine.js";
import { makeGhostHen } from "./models.js";

const lab = createLab({
  env: "studio",
  clock: false,
  view: { target: [0, 3.2, 0], radius: 11, theta: 1.25, phi: 1.3, minRadius: 3, maxRadius: 30 },
});
const { scene } = lab;

const S = 4.2; // the hen is drawn large so the organs are easy to see
const hen = makeGhostHen(0xd9a777, 0.16);
hen.scale.setScalar(S);
hen.rotation.y = 0;
scene.add(hen);
const body = hen.userData.body;

/* ----- organs, in the hen's own coordinates ----- */
const organ = (m) => {
  m.material = ownMat(m.material.color.getHex(), { roughness: 0.5 });
  m.renderOrder = 3;
  body.add(m);
  return m;
};
// path of the food: beak, down the neck, crop, stomachs, intestines, vent
const P = {
  beak: new THREE.Vector3(0, 1.06, 0.66),
  neck: new THREE.Vector3(0, 0.98, 0.55),
  crop: new THREE.Vector3(0, 0.86, 0.5),
  chest: new THREE.Vector3(0, 0.75, 0.36),
  pro: new THREE.Vector3(0, 0.66, 0.2),
  giz: new THREE.Vector3(0, 0.5, 0.05),
  si1: new THREE.Vector3(0.1, 0.44, -0.08),
  si2: new THREE.Vector3(-0.12, 0.5, -0.12),
  si3: new THREE.Vector3(0.12, 0.56, -0.18),
  si4: new THREE.Vector3(-0.1, 0.48, -0.26),
  ceca: new THREE.Vector3(0, 0.52, -0.32),
  li: new THREE.Vector3(0, 0.6, -0.42),
  vent: new THREE.Vector3(0, 0.62, -0.53),
};
const tubeMat = 0xe9a39a;
organ(tube([P.beak, P.neck, P.crop], 0.025, tubeMat));
organ(tube([P.crop, P.chest, P.pro], 0.025, tubeMat));
const crop = organ(ellipsoid(0.09, 1, 0.9, 1, 0xf0b9a5, P.crop.x, P.crop.y, P.crop.z + 0.02));
const pro = organ(ellipsoid(0.05, 0.9, 1.5, 0.9, 0xd98a7a, P.pro.x, P.pro.y, P.pro.z));
const gizzard = organ(ellipsoid(0.1, 1.1, 0.95, 1, 0x9b3d33, P.giz.x, P.giz.y, P.giz.z));
const small = organ(tube([P.giz, P.si1, P.si2, P.si3, P.si4, P.ceca], 0.022, 0xe8b8a0));
const ceca = new THREE.Group();
[-1, 1].forEach((s) => ceca.add(tube([P.ceca, new THREE.Vector3(s * 0.1, 0.46, -0.26), new THREE.Vector3(s * 0.14, 0.38, -0.12)], 0.02, 0xc9917a)));
ceca.children.forEach((m) => organ(m));
const large = organ(tube([P.ceca, P.li, P.vent], 0.026, 0xd99b85));
const liver = organ(ellipsoid(0.11, 1.3, 0.6, 0.8, 0x7a2f2a, 0, 0.66, 0.08));
liver.material.transparent = true;
liver.material.opacity = 0.35;

// grit stones inside the gizzard
const grit = new THREE.Group();
for (let i = 0; i < 9; i++) grit.add(ellipsoid(0.014, 1, 0.8, 1.1, 0x8d8a83, rand(-0.05, 0.05), rand(-0.04, 0.04), rand(-0.05, 0.05)));
grit.position.copy(P.giz);
grit.children.forEach((m) => (m.renderOrder = 4));
body.add(grit);

lab.tag(crop, "crop");
lab.tag(pro, "pro");
lab.tag(gizzard, "gizzard");
lab.tag(small, "small");
lab.tag(ceca, "ceca");
lab.tag(large, "vent");
lab.tag(hen.userData.head, "beak");

/* ----- the food ----- */
const FEEDS = {
  pellets: { name: "Layer pellets", protein: "About 16%", color: 0xb88a4a, size: 0.022, cropMin: 60, gizMin: 30, hard: false },
  grain: { name: "Whole grain", protein: "About 9%", color: 0xe0b84a, size: 0.026, cropMin: 120, gizMin: 60, hard: true },
  scraps: { name: "Kitchen scraps", protein: "Varies, often low", color: 0x6aa84f, size: 0.03, cropMin: 75, gizMin: 45, hard: true },
};
const bits = [];
function makeBits(kind) {
  bits.forEach((b) => body.remove(b));
  bits.length = 0;
  const f = FEEDS[kind];
  for (let i = 0; i < 7; i++) {
    const b = ellipsoid(f.size, 1, 0.9, kind === "grain" ? 1.6 : 1, kind === "scraps" && i % 2 ? 0xc0392b : f.color, P.beak.x, P.beak.y, P.beak.z + 0.12);
    b.material = ownMat(b.material.color.getHex());
    b.renderOrder = 5;
    b.visible = false;
    body.add(b);
    bits.push(b);
  }
}

const state = { minutes: 0, where: "In the feeder" };
function clockText(min) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}
function show() {
  const f = FEEDS[lab.values.feed];
  const protein = lab.values.feed === "pellets" ? "good" : "bad";
  lab.hudLeft(clockText(state.minutes));
  lab.readout([
    { label: "Time since she ate", value: clockText(state.minutes) },
    { label: "Where it is", value: state.where },
    { label: "Protein", value: f.protein, tone: protein },
    { label: "Calcium for shells", value: lab.values.oyster ? "Plenty" : lab.values.feed === "pellets" ? "Most of what she needs" : "Too little", tone: lab.values.oyster ? "good" : lab.values.feed === "pellets" ? "" : "bad" },
  ]);
}

lab.onFrame((dt, t) => {
  grit.visible = lab.values.grit;
  gizzard.scale.set(1.1 * (1 + Math.sin(t * 5) * (state.grinding ? 0.06 : 0)), 0.95, 1);
});

// move every bit along a list of points, a little spread out
async function travel(points, seconds, minutes, where, organKey) {
  state.where = where;
  if (organKey) lab.flash(organKey, 0xe8c06f, Math.min(2, seconds));
  const curve = new THREE.CatmullRomCurve3(points);
  const m0 = state.minutes;
  await lab.tween(seconds, (k) => {
    bits.forEach((b, i) => {
      const kk = clamp(k * 1.15 - i * 0.025, 0, 1);
      b.position.copy(curve.getPoint(kk)).add(new THREE.Vector3(Math.sin(i * 2) * 0.012, Math.cos(i * 3) * 0.012, 0));
    });
    state.minutes = m0 + minutes * k;
    show();
  });
}
async function hold(seconds, minutes, where, organKey, jiggle = 0.03, center = null) {
  state.where = where;
  if (organKey) lab.flash(organKey, 0xe8c06f, Math.min(2.2, seconds));
  const m0 = state.minutes;
  const c = center ?? bits[0].position.clone();
  const base = bits.map(() => new THREE.Vector3(rand(-jiggle, jiggle), rand(-jiggle, jiggle), rand(-jiggle, jiggle)));
  await lab.tween(seconds, (k, lin) => {
    bits.forEach((b, i) => b.position.copy(c).add(base[i].clone().multiplyScalar(0.6 + 0.4 * Math.sin(lin * 20 + i))));
    state.minutes = m0 + minutes * lin;
    show();
  });
}

async function feed() {
  lab.clearLog();
  const kind = lab.values.feed;
  const f = FEEDS[kind];
  const hasGrit = lab.values.grit;
  makeBits(kind);
  state.minutes = 0;
  bits.forEach((b) => (b.visible = true));
  lab.flyTo({ target: [0, 3.8, 1.2], radius: 7, theta: 1.35, phi: 1.3 });
  lab.log(`She picks up a beakful of ${f.name.toLowerCase()}. No teeth, so it goes down whole.`);
  await travel([P.beak, P.neck, P.crop], 1.4, 1, "Down the neck", "beak");
  lab.log("The crop, a pouch at the base of the neck, stores food and softens it.");
  await hold(2.2, f.cropMin, "Crop", "crop", 0.04, P.crop);
  await travel([P.crop, P.chest, P.pro], 1.2, 5, "Proventriculus", "pro");
  lab.log("The proventriculus is the true stomach. It adds acid and enzymes.");
  await hold(1, 10, "Proventriculus", "pro", 0.02, P.pro);
  lab.flyTo({ target: [0, 2.4, 0.2], radius: 7, theta: 1.35, phi: 1.3 });
  await travel([P.pro, P.giz], 0.8, 3, "Gizzard", "gizzard");
  state.grinding = true;
  let ground = true;
  if (!f.hard) {
    lab.log("The gizzard squeezes. Pellets are already ground, so they break up easily, grit or not.");
  } else if (hasGrit) {
    lab.log("The gizzard squeezes the food against the grit and grinds it down. Grit is her teeth.", "good");
  } else {
    ground = false;
    lab.log("The gizzard squeezes, but with no grit inside, hard pieces barely break down.", "bad");
  }
  const s0 = bits.map((b) => b.scale.clone());
  const gm0 = state.minutes;
  await lab.tween(2.4, (k, lin) => {
    bits.forEach((b, i) => {
      b.position.copy(P.giz).add(new THREE.Vector3(Math.sin(lin * 30 + i) * 0.04, Math.cos(lin * 26 + i * 2) * 0.03, Math.sin(lin * 22 + i * 3) * 0.04));
      b.scale.copy(s0[i]).multiplyScalar(ground ? 1 - 0.65 * k : 1 - 0.12 * k);
    });
    state.minutes = gm0 + f.gizMin * (ground ? 1 : 2.5) * lin;
    state.where = "Gizzard";
    show();
  });
  state.grinding = false;
  lab.flyTo({ target: [0, 2.1, -0.6], radius: 7, theta: 1.3, phi: 1.3 });
  lab.log("The small intestine takes in the nutrients.");
  await travel([P.giz, P.si1, P.si2, P.si3, P.si4, P.ceca], 3, 120, "Small intestine", "small");
  lab.log("Some of it detours through the two ceca, where bacteria break down what's left.");
  await hold(1, 15, "Ceca", "ceca", 0.05, P.ceca);
  await travel([P.ceca, P.li, P.vent], 1.2, 20, "Large intestine", "vent");
  state.where = "Out the vent";
  bits.forEach((b) => (b.visible = false));
  lab.burst(hen.localToWorld(P.vent.clone().add(new THREE.Vector3(0, 0, -0.06))), ground ? 0x6b5a3a : f.color, 10, 1.2, 0.08);
  show();
  lab.complete("trip");
  if (!ground) {
    lab.log("Whole bits came out the other end. She got far less out of that meal.", "bad");
    lab.toast("Anything besides complete feed needs grit. Without it, the gizzard can't grind.", "bad", 5);
    lab.complete("nogrit");
  } else if (f.hard) {
    lab.toast("Ground fine and used well. Keep grit out free-choice whenever they eat more than layer feed.", "good", 5);
    lab.complete("grit");
  } else if (lab.values.oyster) {
    lab.toast("Layer feed covers protein, and oyster shell on the side tops up calcium for strong shells.", "good", 5);
    lab.complete("balanced");
  } else {
    lab.toast("Layer feed is a complete diet. Add a dish of oyster shell on the side for extra calcium.", "", 5);
  }
  lab.flyTo(lab.DEFAULT_VIEW);
}

function reset() {
  lab.clearLog();
  makeBits(lab.values.feed);
  state.minutes = 0;
  state.where = "In the feeder";
  state.grinding = false;
  show();
  lab.resetView();
}

lab.start({
  steps: [
    { id: "trip", title: "The whole trip", text: "Feed her once and follow the food all the way through." },
    { id: "nogrit", title: "No grit", text: "Feed whole grain with no grit and watch the gizzard." },
    { id: "grit", title: "Grit does the chewing", text: "Feed whole grain or scraps with grit." },
    { id: "balanced", title: "A complete diet", text: "Feed layer pellets with oyster shell on the side." },
  ],
  parts: [
    { key: "beak", name: "Beak", text: "No teeth. Hens swallow food whole and let the gizzard do the chewing." },
    { key: "crop", name: "Crop", text: "A stretchy pouch at the base of the neck. It's full and round in the evening and should be empty by morning." },
    { key: "pro", name: "Proventriculus", text: "The true stomach. It adds acid and enzymes before food reaches the gizzard." },
    { key: "gizzard", name: "Gizzard", text: "A thick, muscular pouch that grinds food against grit. Hens need grit for anything besides complete feed." },
    { key: "small", name: "Small intestine", text: "Where most nutrients are absorbed into the body." },
    { key: "ceca", name: "Ceca", text: "Two pouches where bacteria break down what's left. Cecal droppings are smelly and pasty, and that's normal." },
    { key: "vent", name: "Large intestine and vent", text: "Water is taken back, and droppings leave through the vent, the same opening the eggs come out of." },
  ],
  controls: [
    { type: "choice", key: "feed", name: "Food", value: "pellets", options: [{ value: "pellets", label: "Layer pellets" }, { value: "grain", label: "Whole grain" }, { value: "scraps", label: "Scraps" }] },
    { type: "toggle", key: "grit", name: "Grit", on: "Free-choice grit", off: "No grit", value: false },
    { type: "toggle", key: "oyster", name: "Oyster shell", on: "In a dish on the side", off: "None", value: false },
  ],
  actions: [{ id: "feedBtn", label: "Feed her", run: feed }],
  onControl() {
    makeBits(lab.values.feed);
    show();
  },
  reset,
});
makeBits("pellets");
show();
