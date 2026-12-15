// Coop Lab lesson: "The molt".
// Once a year, usually in the fall, a hen drops her old feathers and grows a new coat.
// Play the fall, scrub through the weeks, and see what feed does to how long it takes.

import { createLab, THREE, rand, clamp, ownMat } from "./engine.js";
import { makeHen } from "./models.js";

const lab = createLab({
  env: "studio",
  clock: false,
  view: { target: [0, 1.9, 0], radius: 9.5, theta: 0.95, phi: 1.2, minRadius: 3, maxRadius: 26 },
});
const { scene } = lab;

const S = 3.2;
const SKIN = 0xe5b3a3;
const hen = makeHen(SKIN);
hen.scale.setScalar(S);
scene.add(hen);
const U = hen.userData;
const body = U.body;
// the drawn tail cone is skin underneath; the real tail is made of feathers below
U.tail.scale.setScalar(0.55);

/* ----- the feather coat ----- */
const FEATHER = [0xc7782f, 0xb86a27, 0xd48a3c].map((c) => ownMat(c, { roughness: 0.85 }));
const PIN_MAT = ownMat(0x7f8ea6, { roughness: 0.4 });
const GEO = new THREE.SphereGeometry(1, 8, 6);
const PIN_GEO = new THREE.ConeGeometry(1, 1, 6);
PIN_GEO.translate(0, 0.5, 0);

const REGIONS = {
  head: { name: "Head", w: [0.4, 2] },
  neck: { name: "Neck", w: [1, 3] },
  back: { name: "Back", w: [2, 5] },
  breast: { name: "Breast", w: [2.5, 6] },
  wings: { name: "Wings", w: [4, 7] },
  tail: { name: "Tail", w: [5.5, 8] },
};
const groups = {};
Object.keys(REGIONS).forEach((k) => {
  groups[k] = new THREE.Group();
  body.add(groups[k]);
});
const wingGroups = U.wings.map(({ pivot }) => {
  const g = new THREE.Group();
  pivot.add(g);
  return g;
});

const feathers = [];
const _m = new THREE.Matrix4();
const _x = new THREE.Vector3();
const _t = new THREE.Vector3();
const DOWN_BACK = new THREE.Vector3(0, -0.55, -1).normalize();

function addFeather(region, parent, p, n, size, dir = DOWN_BACK) {
  n = n.clone().normalize();
  _t.copy(dir).addScaledVector(n, -dir.dot(n));
  if (_t.lengthSq() < 1e-4) _t.set(0, 0, -1).addScaledVector(n, -n.z);
  _t.normalize();
  _x.crossVectors(n, _t).normalize();
  _m.makeBasis(_x, n, _t);
  const q = new THREE.Quaternion().setFromRotationMatrix(_m);
  const f = new THREE.Mesh(GEO, FEATHER[feathers.length % 3]);
  f.scale.set(size[0], size[1], size[2]);
  f.quaternion.copy(q);
  f.position.copy(p).addScaledVector(n, size[1] * 0.6).addScaledVector(_t, size[2] * 0.45);
  f.castShadow = true;
  parent.add(f);
  // a pin feather grows from the same spot
  const pin = new THREE.Mesh(PIN_GEO, PIN_MAT);
  pin.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n.clone().addScaledVector(_t, 0.6).normalize());
  pin.position.copy(p);
  pin.userData.full = [size[0] * 0.22, size[2] * 0.55];
  pin.visible = false;
  pin.scale.set(0.001, 0.001, 0.001);
  parent.add(pin);
  // and once it drops, it lands on the floor
  const floor = new THREE.Mesh(GEO, f.material);
  floor.scale.copy(f.scale).multiplyScalar(S);
  floor.visible = false;
  const a = rand(0, Math.PI * 2);
  const r = rand(1.2, 3.4);
  floor.userData.rest = new THREE.Vector3(Math.cos(a) * r, size[1] * S * 0.5, Math.sin(a) * r * 0.85);
  floor.userData.spin = rand(0, Math.PI * 2);
  scene.add(floor);
  feathers.push({ region, mesh: f, pin, floor, size, phase: 0, w0: rand(0, 1) });
}

// fibonacci points on a unit sphere
function sphere(n) {
  const out = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    out.push(new THREE.Vector3(Math.cos(g * i) * r, y, Math.sin(g * i) * r));
  }
  return out;
}

// body: an ellipsoid at (0, .62, 0) with radii .42, .378, .525
const TR = new THREE.Vector3(0.42, 0.378, 0.525);
const TC = new THREE.Vector3(0, 0.62, 0);
sphere(190).forEach((u) => {
  if (u.y < -0.75) return; // under the belly
  const p = new THREE.Vector3(u.x * TR.x, u.y * TR.y, u.z * TR.z).add(TC);
  const n = new THREE.Vector3(u.x / TR.x, u.y / TR.y, u.z / TR.z);
  const region = u.y > 0.15 && u.z < 0.35 ? "back" : "breast";
  addFeather(region, groups[region], p, n, [0.075, 0.02, 0.11]);
});
// head: a sphere at (0, 1.08, .42), r .2
sphere(46).forEach((u) => {
  if (u.z > 0.55 && u.y < 0.5) return; // face and beak stay bare
  if (u.y < -0.55) return;
  const p = u.clone().multiplyScalar(0.205).add(new THREE.Vector3(0, 1.08, 0.42));
  addFeather("head", groups.head, p, u, [0.045, 0.014, 0.06], new THREE.Vector3(0, -0.2, -1).normalize());
});
// neck: rings between the head and the shoulders
for (let i = 0; i < 5; i++) {
  const k = i / 4;
  const c = new THREE.Vector3(0, 0.9 + k * 0.12, 0.26 + k * 0.12);
  const r = 0.2 - k * 0.05;
  for (let j = 0; j < 10; j++) {
    const a = (j / 10) * Math.PI * 2 + i * 0.3;
    const n = new THREE.Vector3(Math.cos(a), Math.sin(a) * 0.6, Math.sin(a) * 0.8);
    addFeather("neck", groups.neck, c.clone().add(n.clone().multiplyScalar(r)), n, [0.06, 0.016, 0.1], new THREE.Vector3(0, -1, -0.3).normalize());
  }
}
// wings: coverts on the wing, long flight feathers at the back
U.wings.forEach(({ side }, wi) => {
  const g = wingGroups[wi];
  const WC = new THREE.Vector3(side * 0.04, -0.12, -0.12);
  const WR = new THREE.Vector3(0.075, 0.21, 0.39);
  sphere(40).forEach((u) => {
    if (u.x * side < -0.2) return; // the side against the body
    const p = new THREE.Vector3(u.x * WR.x, u.y * WR.y, u.z * WR.z).add(WC);
    const n = new THREE.Vector3(u.x / WR.x, u.y / WR.y, u.z / WR.z);
    addFeather("wings", g, p, n, [0.06, 0.016, 0.1]);
  });
  for (let i = 0; i < 7; i++) {
    const p = new THREE.Vector3(side * 0.06, -0.18 + i * 0.035, -0.32 - i * 0.02);
    addFeather("wings", g, p, new THREE.Vector3(side, 0.2, 0), [0.05, 0.012, 0.24], new THREE.Vector3(0, -0.25, -1).normalize());
  }
});
// tail: a fan of long feathers
for (let i = 0; i < 12; i++) {
  const a = (i / 11 - 0.5) * 1.2;
  const p = new THREE.Vector3(Math.sin(a) * 0.12, 0.86, -0.42);
  const dir = new THREE.Vector3(Math.sin(a) * 0.35, 0.9, -0.55).normalize();
  addFeather("tail", groups.tail, p, new THREE.Vector3(Math.sin(a), 0.3, 0.6), [0.06, 0.014, 0.34], dir);
}

/* ----- the molt timeline ----- */
const FEEDS = {
  layer: { name: "Layer feed", protein: "About 16%", F: 1 },
  protein: { name: "Higher protein", protein: "About 20%", F: 0.72 },
  scratch: { name: "Lots of scratch", protein: "Under 12%", F: 1.4 },
};
const state = { w: 0, F: 1, end: 12, firstDrop: 0, playing: false, eggs: 0 };

function plan() {
  const F = FEEDS[lab.values.feed].F;
  state.F = F;
  let end = 0;
  let first = 99;
  feathers.forEach((f) => {
    const [a, b] = REGIONS[f.region].w;
    f.drop = (a + f.w0 * (b - a)) * F;
    f.pinStart = f.drop + 0.4 * F;
    f.grow = f.pinStart + 1.3 * F;
    f.full = f.grow + 1.6 * F;
    end = Math.max(end, f.full);
    first = Math.min(first, f.drop);
  });
  state.end = end;
  state.firstDrop = first;
}

const _p = new THREE.Vector3();
function dropAnimated(f) {
  const fl = f.floor;
  f.mesh.getWorldPosition(_p);
  const from = _p.clone();
  const to = fl.userData.rest;
  fl.visible = true;
  fl.position.copy(from);
  const drift = new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6));
  lab.tween(rand(1, 1.6), (k, lin) => {
    if (!fl.userData.falling) return;
    fl.position.lerpVectors(from, to, k);
    fl.position.addScaledVector(drift, Math.sin(lin * Math.PI));
    fl.position.y = from.y + (to.y - from.y) * lin;
    fl.rotation.set(Math.sin(lin * 9) * 0.7 * (1 - lin), fl.userData.spin + lin * 3, Math.cos(lin * 7) * 0.5 * (1 - lin));
  }).then(() => {
    if (fl.userData.falling) settle(fl);
  }, () => {});
  fl.userData.falling = true;
}
function settle(fl) {
  fl.userData.falling = false;
  fl.position.copy(fl.userData.rest);
  fl.rotation.set(0, fl.userData.spin + 3, 0);
}

function apply(w, animate) {
  state.w = w;
  let on = 0;
  let pins = 0;
  feathers.forEach((f) => {
    const { mesh, pin, floor } = f;
    let fs = 1;
    let ps = 0;
    if (w >= f.drop) {
      fs = 0;
      if (w >= f.pinStart) ps = clamp((w - f.pinStart) / (0.7 * state.F), 0, 1);
      if (w >= f.grow) {
        const k = clamp((w - f.grow) / (f.full - f.grow), 0, 1);
        fs = k;
        ps = 1 - k;
      }
      if (!floor.visible) {
        if (animate) dropAnimated(f);
        else {
          floor.visible = true;
          settle(floor);
        }
      }
    } else if (floor.visible) {
      floor.visible = false;
      floor.userData.falling = false;
    }
    mesh.visible = fs > 0.02;
    mesh.scale.set(f.size[0] * Math.max(fs, 0.02), f.size[1], f.size[2] * Math.max(fs, 0.02));
    pin.visible = ps > 0.02;
    const [r, h] = pin.userData.full;
    pin.scale.set(r, h * Math.max(ps, 0.01), r);
    if (pin.visible) pins++;
    if (fs > 0.6) on++;
  });
  const coat = on / feathers.length;
  const eggs = eggsAt(w);
  state.coat = coat;
  state.pins = pins;
  lab.hudLeft(`Week ${Math.floor(w)}`);
  lab.readout([
    { label: "Feed", value: `${FEEDS[lab.values.feed].name}, ${FEEDS[lab.values.feed].protein} protein` },
    { label: "Coat", value: `${Math.round(coat * 100)}% feathered`, tone: coat > 0.9 ? "good" : coat < 0.6 ? "bad" : "" },
    { label: "Pin feathers", value: pins ? `${pins} coming in` : "None", tone: pins > 20 ? "bad" : "" },
    { label: "Eggs this week", value: String(eggs), tone: eggs === 0 ? "bad" : eggs >= 5 ? "good" : "" },
    { label: "Whole molt", value: `About ${Math.round(state.end)} weeks` },
  ]);
  return { coat, pins, eggs };
}
function eggsAt(w) {
  if (w < state.firstDrop + 0.3) return 5;
  if (w < state.end - 0.5) return 0;
  return Math.min(5, Math.round((w - state.end + 0.5) * 2.5));
}

/* ----- playing the fall ----- */
async function play() {
  lab.resetView();
  lab.clearLog();
  plan();
  resetCoat();
  state.playing = true;
  const total = Math.ceil(state.end + 2);
  const said = new Set();
  const say = (key, text, tone) => {
    if (said.has(key)) return;
    said.add(key);
    lab.log(text, tone);
  };
  let eggsLost = 0;
  try {
    for (let wk = 0; wk < total; wk++) {
      await lab.tween(0.85, (k) => {
        const w = wk + k;
        const n = Math.max(1, Math.round(w));
        apply(w, true);
        lab.set("week", Math.round(w * 2) / 2, false);
        if (w > state.firstDrop) say("start", `Week ${n}: the first feathers drop from her head and neck.`);
        if (w > 4 * state.F) say("back", `Week ${n}: her back and breast are thin now. Feathers all over the coop floor.`);
        if (state.pins > 30) say("pins", `Week ${n}: pin feathers are coming in. They look like spiky quills and are tender.`, "bad");
        if (w > 5.2 * state.F) say("wings", `Week ${n}: wings and tail go last.`);
      });
      eggsLost += 5 - eggsAt(wk + 0.5);
    }
  } finally {
    state.playing = false;
  }
  const feed = lab.values.feed;
  lab.log(`New coat in about ${Math.round(state.end)} weeks. She skipped about ${eggsLost} eggs while her body put its protein into feathers.`, "good");
  lab.complete("whole");
  lab.complete("order");
  if (feed === "protein") {
    lab.toast("More protein, faster regrowth. A higher-protein feed during the molt helps her finish sooner.", "good", 6);
    lab.complete("protein");
  }
  if (feed === "scratch") {
    lab.toast("Scratch and treats are low in protein, so the new coat came in slowly. Keep treats small.", "bad", 6);
    lab.complete("scratch");
  }
}

async function pickUp() {
  const pins = state.pins ?? 0;
  const startY = hen.position.y;
  if (pins > 20) {
    await lab.tween(0.9, (k, lin) => {
      body.rotation.z = Math.sin(lin * 40) * 0.08 * (1 - lin);
      U.head.rotation.y = Math.sin(lin * 30) * 0.4 * (1 - lin);
      hen.position.y = startY + Math.sin(lin * Math.PI) * 0.4;
    });
    lab.toast("She flinched. Pin feathers have a blood supply and are sore to the touch.", "bad", 5);
    lab.log("Pin feathers hurt when pressed. Handle her as little as you can until they open up.", "bad");
    lab.complete("pins");
  } else {
    await lab.tween(0.9, (k, lin) => {
      hen.position.y = startY + Math.sin(lin * Math.PI) * 0.6;
    });
    lab.log(state.w > 0 && state.coat < 0.9 ? "She's bare in spots but no quills yet, so holding her is fine." : "Calm and comfortable. No pin feathers right now.");
  }
  hen.position.y = startY;
}

function resetCoat() {
  feathers.forEach((f) => {
    f.floor.visible = false;
    f.floor.userData.falling = false;
  });
  apply(0, false);
}

function reset() {
  lab.clearLog();
  plan();
  resetCoat();
  lab.set("week", 0, false);
  lab.resetView();
}

lab.tag(groups.head, "head");
lab.tag(groups.neck, "neck");
lab.tag(groups.back, "back");
lab.tag(wingGroups[1], "wings");
lab.tag(groups.tail, "tail");

lab.start({
  steps: [
    { id: "whole", title: "A whole molt", text: "Press Play the fall and watch her trade her old coat for a new one." },
    { id: "order", title: "Head to tail", text: "Notice the order: head and neck first, then body, then wings and tail." },
    { id: "pins", title: "Pin feathers", text: "Drag the weeks to where the blue quills show, then pick her up." },
    { id: "protein", title: "More protein", text: "Switch to higher-protein feed and play the fall again." },
    { id: "scratch", title: "Too many treats", text: "Try lots of scratch and see what happens." },
  ],
  parts: [
    { key: "head", name: "Head and neck", text: "The molt usually starts here. A hen can look scruffy for weeks." },
    { key: "back", name: "Back and breast", text: "Body feathers drop next. You'll find drifts of them in the coop. That's normal, not a fight or a predator." },
    { key: "wings", name: "Wings", text: "Flight feathers drop a few at a time, so she's never fully grounded." },
    { key: "tail", name: "Tail", text: "Usually last to go and last to come back." },
    { key: "pins", name: "Pin feathers", text: "New feathers grow in a waxy sheath, like a quill. They carry blood and are tender, so handle her gently and as little as you can." },
  ],
  controls: [
    { type: "choice", key: "feed", name: "Feed during the molt", value: "layer", options: Object.entries(FEEDS).map(([value, f]) => ({ value, label: f.name })) },
    { type: "slider", key: "week", name: "Week", min: 0, max: 18, step: 0.5, value: 0, live: true, format: (v) => `Week ${v}` },
  ],
  actions: [
    { id: "playBtn", label: "Play the fall", run: play },
    { id: "pickBtn", label: "Pick her up", run: pickUp },
  ],
  onControl(key) {
    if (state.playing) return;
    if (key === "feed") {
      plan();
      resetCoat();
      lab.set("week", 0, false);
      return;
    }
    if (key === "week") {
      const w = lab.values.week;
      apply(w, false);
      if (w >= 5.5 * state.F) lab.complete("order");
    }
  },
  reset,
});
plan();
apply(0, false);
