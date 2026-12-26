// Coop Lab lesson: "Lock up for the night".
// A 3D coop and run. Each defense can be switched off, and each predator
// tests one weak spot. Plain ES module, no build step. three.js is vendored
// in assets/vendor/three/ because the site's CSP only allows same-origin scripts.

import * as THREE from "../assets/vendor/three/three.module.min.js";

const $ = (id) => document.getElementById(id);
const stage = $("labStage");
const canvas = $("labCanvas");

/* ------------------------------------------------------------------ */
/* Lesson content                                                      */
/* ------------------------------------------------------------------ */

const DEFENSES = [
  { key: "door", name: "Pop door shut at night", on: "Closed after the hens go in", off: "Left open all night" },
  { key: "mesh", name: "Hardware cloth", on: "1/2-inch welded mesh", off: "Chicken wire instead" },
  { key: "apron", name: "Dig barrier", on: "Wire apron around the run", off: "No apron" },
  { key: "latch", name: "Run gate latch", on: "Two-step latch", off: "Hook-and-eye only" },
  { key: "roof", name: "Covered run", on: "Roof over the run", off: "Open top" },
  { key: "gaps", name: "Vent covered", on: "Mesh over the vent", off: "Open gap under the roof" },
];

const STEPS = [
  { id: "reach", title: "Reach-through", text: "Swap in chicken wire, then send a raccoon. Roosting hens sit right by the window." },
  { id: "latch", title: "Two little hooks", text: "Use a hook-and-eye latch and watch a raccoon open the run gate." },
  { id: "door", title: "Door left open", text: "Leave the pop door open and let a raccoon walk into the coop. It has to get into the run first, so weaken one more thing." },
  { id: "dig", title: "Under the wall", text: "Take away the apron and let a fox dig into the run at dusk." },
  { id: "hawk", title: "From above", text: "Take the roof off the run and send the hawk at midday." },
  { id: "gap", title: "Through the gap", text: "Leave the vent uncovered and let a weasel find it at night." },
  { id: "safe", title: "Nothing gets in", text: "Turn every defense back on and play a whole day and night without losing a hen." },
];

const PARTS = [
  { key: "coop", name: "Coop", text: "Where the hens sleep and lay. At night it is the last line of defense, so every opening in it matters." },
  { key: "popdoor", name: "Pop door", text: "The small door the hens use. Close it every night after they go in, or use an automatic door and check that it really closed." },
  { key: "ramp", name: "Ramp", text: "Lets the hens walk up to the pop door. The cleats give their feet something to grip." },
  { key: "roost", name: "Roost bar", text: "Hens sleep perched up off the floor. Here the roost sits near the window, which is right where a raccoon reaches if the wire is weak." },
  { key: "nest", name: "Nest box", text: "Where the hens lay. Collect eggs every day so they don't draw skunks, rats and snakes." },
  { key: "window", name: "Window", text: "Light and air in, predators out. Cover it with 1/2-inch hardware cloth held on with screws and fender washers, not just staples." },
  { key: "vent", name: "Vent", text: "A strip under the roof lets damp air out. It needs hardware cloth over it, or it is a door for weasels." },
  { key: "run", name: "Run walls", text: "The daytime yard. Walls of hardware cloth stop reaching hands and stand up to pushing dogs." },
  { key: "gate", name: "Gate and latch", text: "Raccoons work out hook-and-eye latches and plain slide bolts. Use a latch that takes two separate motions, or add a carabiner." },
  { key: "roof", name: "Run roof", text: "Stops hawks and owls from dropping in and stops climbers coming over the top. Bird netting alone keeps out hawks but not raccoons or cats." },
  { key: "apron", name: "Wire apron", text: "Wire laid flat on the ground 12 to 24 inches out from the run. A digger starts at the wall, hits wire and gives up. Grass grows through and hides it." },
];

const PREDATORS = [
  { key: "hawk", name: "Hawk", when: "Midday", how: "Drops into open-top runs from above.", stops: "A covered run. Hawks and owls are protected by federal law, so cover is the answer." },
  { key: "fox", name: "Fox", when: "Dusk", how: "Digs under the run wall where it meets the ground.", stops: "A wire apron, or hardware cloth buried about 12 inches down." },
  { key: "raccoon", name: "Raccoon", when: "Night", how: "Reaches through weak wire, opens simple latches, climbs over open tops and walks through open doors.", stops: "Hardware cloth, a two-step latch, a covered run and a pop door shut every night." },
  { key: "weasel", name: "Weasel", when: "Night", how: "Squeezes through any gap bigger than about an inch.", stops: "Hardware cloth over every vent and no gaps over about an inch." },
];

const HEN_COUNT = 6;

const state = {
  def: Object.fromEntries(DEFENSES.map((d) => [d.key, true])),
  hour: 10,
  busy: false,
  safe: HEN_COUNT,
  done: new Set(),
  cutaway: false,
  doorOpen: true,
  gateOpen: false,
  run: 0,
};

/* ------------------------------------------------------------------ */
/* Panel UI                                                            */
/* ------------------------------------------------------------------ */

function buildPanel() {
  // Tabs
  const tabs = [...document.querySelectorAll('.lab-tabs [role="tab"]')];
  const select = (tab) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute("aria-controls")).hidden = !on;
    });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => select(tab));
    tab.addEventListener("keydown", (e) => {
      let next = null;
      if (e.key === "ArrowRight") next = tabs[(i + 1) % tabs.length];
      if (e.key === "ArrowLeft") next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (next) {
        e.preventDefault();
        next.focus();
        select(next);
      }
    });
  });
  state.selectTab = (id) => select($(id));

  // Steps
  $("stepList").innerHTML = STEPS.map(
    (s) => `<li data-step="${s.id}"><div><strong>${s.title}</strong><span>${s.text}</span></div></li>`
  ).join("");

  // Parts
  $("partList").innerHTML = PARTS.map(
    (p) => `<li><button type="button" data-part="${p.key}" aria-pressed="false">${p.name}</button></li>`
  ).join("");
  $("partList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-part]");
    if (b) selectPart(b.dataset.part, true);
  });

  // Predators
  $("predatorList").innerHTML = PREDATORS.map(
    (p) => `<li>
      <h3>${p.name} <span class="lab-when">${p.when}</span></h3>
      <p>${p.how}</p>
      <p><strong>What stops it:</strong> ${p.stops}</p>
      <button class="lab-send" type="button" data-send="${p.key}">Send in the ${p.name.toLowerCase()}</button>
    </li>`
  ).join("");
  $("predatorList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-send]");
    if (b) runSingle(b.dataset.send);
  });

  // Defenses
  $("defenseList").innerHTML = DEFENSES.map(
    (d) => `<li class="lab-defense" data-def="${d.key}">
      <span class="lab-defense-label" id="def-${d.key}"><strong>${d.name}</strong><span>${d.on}</span></span>
      <button class="lab-toggle" type="button" role="switch" aria-checked="true" aria-labelledby="def-${d.key}" data-toggle="${d.key}"></button>
    </li>`
  ).join("");
  $("defenseList").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-toggle]");
    if (!b || state.busy) return;
    const key = b.dataset.toggle;
    state.def[key] = !state.def[key];
    syncDefenses();
  });

  $("playBtn").addEventListener("click", () => runDay());
  $("resetBtn").addEventListener("click", () => resetLesson());
  $("cutawayBtn").addEventListener("click", () => {
    state.cutaway = !state.cutaway;
    $("cutawayBtn").setAttribute("aria-pressed", String(state.cutaway));
    applyCutaway();
  });
  $("viewBtn").addEventListener("click", () => flyTo(DEFAULT_VIEW));
}

function syncDefenses() {
  DEFENSES.forEach((d) => {
    const on = state.def[d.key];
    const row = document.querySelector(`.lab-defense[data-def="${d.key}"]`);
    row.classList.toggle("is-weak", !on);
    row.querySelector(".lab-defense-label span").textContent = on ? d.on : d.off;
    row.querySelector("button").setAttribute("aria-checked", String(on));
  });
  applyDefenseVisuals();
}

function setBusy(busy) {
  state.busy = busy;
  $("playBtn").disabled = busy;
  document.querySelectorAll(".lab-toggle, .lab-send").forEach((b) => (b.disabled = busy));
  $("resetBtn").textContent = busy ? "Stop" : "Reset";
}

function logLine(text, tone = "") {
  const li = document.createElement("li");
  if (tone) li.className = `is-${tone}`;
  const b = document.createElement("b");
  b.textContent = clockText(state.hour) + " ";
  li.append(b, document.createTextNode(text));
  $("labLog").append(li);
  $("labLog").scrollTop = $("labLog").scrollHeight;
}

let toastTimer = 0;
function toast(text, tone = "", seconds = 3.2) {
  const el = $("labToast");
  el.textContent = text;
  el.className = `lab-toast is-on${tone ? ` is-${tone}` : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "lab-toast"), seconds * 1000);
}

function updateHens() {
  const el = $("labHens");
  el.textContent = `${state.safe} of ${HEN_COUNT} hens safe`;
  el.classList.toggle("is-loss", state.safe < HEN_COUNT);
}

function completeStep(id) {
  if (state.done.has(id)) return;
  state.done.add(id);
  const li = document.querySelector(`[data-step="${id}"]`);
  if (li) li.classList.add("is-done");
  $("stepCount").textContent = `${state.done.size}/${STEPS.length}`;
  const step = STEPS.find((s) => s.id === id);
  setTimeout(() => toast(`Challenge done: ${step.title} (${state.done.size}/${STEPS.length})`, "good", 3), 1400);
}

function clockText(h) {
  const hh = Math.floor(((h % 24) + 24) % 24);
  const mm = Math.floor((h - Math.floor(h)) * 60);
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/* ------------------------------------------------------------------ */
/* Three.js setup                                                      */
/* ------------------------------------------------------------------ */

function syncDefensesUIOnly() {
  DEFENSES.forEach((d) => {
    const row = document.querySelector(`.lab-defense[data-def="${d.key}"]`);
    if (row) row.querySelector("button").disabled = true;
  });
  $("playBtn").disabled = true;
}

let renderer = null;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (err) {
  renderer = null;
  $("labFallback").hidden = false;
  buildPanel();
  syncDefensesUIOnly();
}

if (renderer) {

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 400);

const hemi = new THREE.HemisphereLight(0xeaf4f0, 0x5d6b3e, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 120 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);
const glow = new THREE.PointLight(0xffc46b, 0, 11, 1.6);
glow.position.set(-4, 5.3, 0);
scene.add(glow);
scene.fog = new THREE.Fog(0xcfe3e0, 70, 160);

const COLORS = {
  grass: 0x8fae68,
  grassDark: 0x6f9150,
  dirt: 0xb9a37a,
  wood: 0x9a7650,
  woodDark: 0x6e5236,
  coop: 0xa75535,
  trim: 0xf3ead6,
  roof: 0x3f5f42,
  metal: 0xb4b0a6,
  shavings: 0xd9c393,
};

const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.88, metalness: 0, flatShading: true, ...opts }));
  }
  return matCache.get(key);
}

function box(w, h, d, color, x = 0, y = 0, z = 0, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === "number" ? mat(color, opts) : color);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function tagPart(obj, key) {
  obj.userData.part = key;
  partObjects[key] = obj;
  return obj;
}
const partObjects = {};

/* ----- mesh textures ----- */

function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return t;
}

const clothTex = canvasTexture(64, 64, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = "rgba(70,72,70,1)";
  g.lineWidth = 7;
  g.strokeRect(0, 0, w, h);
});
clothTex.repeat.set(5, 5);

const wireTex = canvasTexture(128, 222, (g, w, h) => {
  // two rows of hexagons, twisted chicken wire
  g.clearRect(0, 0, w, h);
  g.strokeStyle = "rgba(190,192,188,1)";
  g.lineWidth = 3.5;
  const r = 64;
  const hexAt = (cx, cy) => {
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI / 6 + (i * Math.PI) / 3;
      const px = cx + r * Math.cos(a);
      const py = cy + r * Math.sin(a) * 0.87;
      if (i === 0) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  };
  hexAt(0, 0);
  hexAt(128, 0);
  hexAt(64, 111);
  hexAt(0, 222);
  hexAt(128, 222);
});
wireTex.repeat.set(0.9, 0.9);

const clothMat = new THREE.MeshStandardMaterial({
  map: clothTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.4,
});
const wireMat = new THREE.MeshStandardMaterial({
  map: wireTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5,
});
const apronMat = new THREE.MeshStandardMaterial({
  map: clothTex.clone(), transparent: true, depthWrite: false, roughness: 0.6, metalness: 0.3, color: 0xdedbd2,
});
apronMat.map.repeat.set(5, 5);

const meshPanels = [];
function meshPanel(w, h, x, y, z, rotY = 0, parent = scene) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  const m = new THREE.Mesh(g, clothMat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.renderOrder = 2;
  parent.add(m);
  meshPanels.push(m);
  return m;
}

/* ------------------------------------------------------------------ */
/* Yard                                                                */
/* ------------------------------------------------------------------ */

const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), mat(COLORS.grass));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const runFloor = new THREE.Mesh(new THREE.PlaneGeometry(11, 7), mat(COLORS.dirt));
runFloor.rotation.x = -Math.PI / 2;
runFloor.position.set(4.5, 0.01, 0);
runFloor.receiveShadow = true;
scene.add(runFloor);

function tree(x, z, s = 1) {
  const g = new THREE.Group();
  g.add(box(0.7 * s, 3 * s, 0.7 * s, COLORS.woodDark, 0, 1.5 * s, 0));
  const leaves = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6 * s, 0), mat(0x557d43));
  leaves.position.y = 4.6 * s;
  leaves.castShadow = true;
  g.add(leaves);
  const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.8 * s, 0), mat(0x648e4c));
  top.position.set(0.6 * s, 6 * s, 0.3 * s);
  top.castShadow = true;
  g.add(top);
  g.position.set(x, 0, z);
  scene.add(g);
}
tree(-18, -14, 1.3);
tree(20, -16, 1.1);
tree(-24, 8, 1);
tree(26, 10, 1.2);
tree(8, -26, 1.4);

function shrub(x, z, s = 1) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1.2 * s, 0), mat(COLORS.grassDark));
  m.position.set(x, 0.7 * s, z);
  m.castShadow = true;
  scene.add(m);
}
[[-11, -6], [-12, -4.5, 0.8], [14, 6], [15, 4.8, 0.7], [-3, -12], [12, -9, 0.9]].forEach((a) => shrub(...a));

// a far-off fence line
for (let i = -30; i <= 30; i += 4) {
  scene.add(box(0.35, 4, 0.35, COLORS.woodDark, i, 2, -30));
}
scene.add(box(62, 0.3, 0.15, COLORS.woodDark, 0, 3.4, -30));
scene.add(box(62, 0.3, 0.15, COLORS.woodDark, 0, 1.6, -30));

// stars
const starGeo = new THREE.BufferGeometry();
const starPos = [];
for (let i = 0; i < 400; i++) {
  const th = Math.random() * Math.PI * 2;
  const ph = Math.random() * Math.PI * 0.42;
  starPos.push(150 * Math.sin(ph) * Math.cos(th), 150 * Math.cos(ph), 150 * Math.sin(ph) * Math.sin(th));
}
starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.7, transparent: true, opacity: 0, fog: false }));
scene.add(stars);

/* ------------------------------------------------------------------ */
/* Coop                                                                */
/* Coop body spans x -7..-1, z -2..2, floor at y 2, walls to y 6.      */
/* ------------------------------------------------------------------ */

const coop = tagPart(new THREE.Group(), "coop");
scene.add(coop);

function extrudeWall(width, height, holes, color) {
  const s = new THREE.Shape();
  s.moveTo(-width / 2, 0);
  s.lineTo(width / 2, 0);
  s.lineTo(width / 2, height);
  s.lineTo(-width / 2, height);
  s.lineTo(-width / 2, 0);
  holes.forEach(([x0, y0, x1, y1]) => {
    const h = new THREE.Path();
    h.moveTo(x0, y0);
    h.lineTo(x0, y1);
    h.lineTo(x1, y1);
    h.lineTo(x1, y0);
    h.lineTo(x0, y0);
    s.holes.push(h);
  });
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: false }), mat(color));
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

// legs and floor
[[-6.8, -1.8], [-6.8, 1.8], [-1.2, -1.8], [-1.2, 1.8]].forEach(([x, z]) => coop.add(box(0.32, 2, 0.32, COLORS.wood, x, 1, z)));
coop.add(box(6.2, 0.2, 4.2, COLORS.wood, -4, 1.95, 0));
const shavings = box(5.7, 0.06, 3.7, COLORS.shavings, -4, 2.08, 0);
coop.add(shavings);

// front wall (z = 2) with window and vent holes. Local x = world x + 4.
const WINDOW = { x: -2.8, y: 4.25 }; // window spans world x -3.8..-1.8, y 3.6..4.9
const frontWall = extrudeWall(6, 4, [
  [WINDOW.x + 4 - 1, 1.6, WINDOW.x + 4 + 1, 2.9], // window
  [-2.8, 3.62, 2.8, 3.9], // vent strip under the roof
], COLORS.coop);
frontWall.position.set(-4, 2, 1.85);
coop.add(frontWall);

const frontTrim = new THREE.Group();
coop.add(frontTrim);
// clean-out door panel (decorative)
frontTrim.add(box(1.8, 2.9, 0.08, 0xb8664a, -5.4, 3.75, 2.04));
frontTrim.add(box(0.3, 0.12, 0.1, 0x3b3b3b, -6.2, 4.7, 2.09));
frontTrim.add(box(0.3, 0.12, 0.1, 0x3b3b3b, -6.2, 2.8, 2.09));
frontTrim.add(box(0.12, 0.35, 0.12, 0x3b3b3b, -4.65, 3.75, 2.1));
// corner trim
[-6.95, -1.05].forEach((x) => frontTrim.add(box(0.16, 4, 0.16, COLORS.trim, x, 4, 2.02)));
frontTrim.add(box(6.1, 0.16, 0.16, COLORS.trim, -4, 2.08, 2.02));

const windowGroup = tagPart(new THREE.Group(), "window");
coop.add(windowGroup);
windowGroup.add(box(2.2, 0.14, 0.14, COLORS.trim, WINDOW.x, 3.55, 2.04));
windowGroup.add(box(2.2, 0.14, 0.14, COLORS.trim, WINDOW.x, 4.95, 2.04));
windowGroup.add(box(0.14, 1.5, 0.14, COLORS.trim, WINDOW.x - 1.05, 4.25, 2.04));
windowGroup.add(box(0.14, 1.5, 0.14, COLORS.trim, WINDOW.x + 1.05, 4.25, 2.04));
meshPanel(2, 1.3, WINDOW.x, 4.25, 1.93, 0, windowGroup);

const ventGroup = tagPart(new THREE.Group(), "vent");
coop.add(ventGroup);
const ventMesh = meshPanel(5.6, 0.3, -4, 5.76, 1.93, 0, ventGroup);
const ventShadow = box(5.6, 0.28, 0.05, 0x1d1a16, -4, 5.76, 1.7);
ventShadow.castShadow = false;
ventGroup.add(ventShadow);
ventShadow.visible = false;

// back and left walls
coop.add(box(6, 4, 0.15, COLORS.coop, -4, 4, -1.925));
coop.add(box(0.15, 4, 4, COLORS.coop, -6.925, 4, 0));

// right wall (x = -1) with the pop door hole; shape x maps to world z
const rightWall = extrudeWall(4, 4, [[-0.65, 0.1, 0.65, 1.45]], COLORS.coop);
rightWall.rotation.y = Math.PI / 2;
rightWall.position.set(-1.15, 2, 0);
coop.add(rightWall);

// gables
function gable(x) {
  const s = new THREE.Shape();
  s.moveTo(-2.2, 0);
  s.lineTo(2.2, 0);
  s.lineTo(0, 1.35);
  s.lineTo(-2.2, 0);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.15, bevelEnabled: false }), mat(COLORS.trim));
  m.rotation.y = Math.PI / 2;
  m.position.set(x, 6, 0);
  m.castShadow = true;
  return m;
}
coop.add(gable(-7), gable(-1.15));

// roof
const roofFront = box(7, 0.14, 2.95, COLORS.roof, -4, 6.72, 1.27);
roofFront.rotation.x = Math.atan2(1.4, 2.5);
const roofBack = box(7, 0.14, 2.95, COLORS.roof, -4, 6.72, -1.27);
roofBack.rotation.x = -Math.atan2(1.4, 2.5);
coop.add(roofFront, roofBack);
coop.add(box(7.1, 0.18, 0.2, COLORS.trim, -4, 7.42, 0));

// pop door (slides up in a track)
const popdoor = tagPart(new THREE.Group(), "popdoor");
coop.add(popdoor);
const doorPanel = box(0.08, 1.4, 1.35, 0xd8cdb3, -0.96, 2.82, 0);
popdoor.add(doorPanel);
popdoor.add(box(0.1, 3.1, 0.12, COLORS.trim, -0.95, 3.55, 0.74));
popdoor.add(box(0.1, 3.1, 0.12, COLORS.trim, -0.95, 3.55, -0.74));

// ramp
const ramp = tagPart(new THREE.Group(), "ramp");
scene.add(ramp);
const RAMP_TOP = new THREE.Vector3(-0.9, 2.12, 0);
const RAMP_BOTTOM = new THREE.Vector3(2.8, 0.02, 0);
{
  const len = RAMP_TOP.distanceTo(RAMP_BOTTOM);
  const board = box(len, 0.12, 1.1, COLORS.wood, (RAMP_TOP.x + RAMP_BOTTOM.x) / 2, (RAMP_TOP.y + RAMP_BOTTOM.y) / 2 - 0.06, 0);
  const ang = Math.atan2(RAMP_BOTTOM.y - RAMP_TOP.y, RAMP_BOTTOM.x - RAMP_TOP.x);
  board.rotation.z = ang;
  ramp.add(board);
  for (let i = 1; i < 6; i++) {
    const p = RAMP_TOP.clone().lerp(RAMP_BOTTOM, i / 6);
    const cleat = box(0.08, 0.08, 1.05, COLORS.woodDark, p.x, p.y + 0.04, 0);
    cleat.rotation.z = ang;
    ramp.add(cleat);
  }
}

// roost bar inside, near the window
const roost = tagPart(new THREE.Group(), "roost");
coop.add(roost);
const ROOST = { y: 4.1, z: 0.95 };
{
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.8, 8), mat(COLORS.wood));
  bar.rotation.z = Math.PI / 2;
  bar.position.set(-3.9, ROOST.y, ROOST.z);
  bar.castShadow = true;
  roost.add(bar);
  roost.add(box(0.15, 2.1, 0.15, COLORS.woodDark, -6.2, 3.1, ROOST.z));
  roost.add(box(0.15, 2.1, 0.15, COLORS.woodDark, -1.6, 3.1, ROOST.z));
}

// nest box on the left end
const nest = tagPart(new THREE.Group(), "nest");
coop.add(nest);
nest.add(box(1.3, 1.2, 2.5, COLORS.coop, -7.65, 3.1, 0));
{
  const lid = box(1.55, 0.12, 2.7, COLORS.roof, -7.68, 3.85, 0);
  lid.rotation.z = 0.35;
  nest.add(lid);
  nest.add(box(0.1, 0.1, 0.5, 0x3b3b3b, -8.33, 3.3, 0));
}

/* ------------------------------------------------------------------ */
/* Run                                                                 */
/* Run spans x -1..10, z -3.5..3.5, 6 ft tall. Gate on the front.      */
/* ------------------------------------------------------------------ */

const run = tagPart(new THREE.Group(), "run");
scene.add(run);
const RUN = { x0: -1, x1: 10, z0: -3.5, z1: 3.5, h: 6 };
const GATE = { x0: 6, x1: 8.5 };

// posts
[-1, 2.5, GATE.x0, GATE.x1, 10].forEach((x) => run.add(box(0.32, 6.2, 0.32, COLORS.wood, x, 3.1, RUN.z1)));
[-1, 3, 6.5, 10].forEach((x) => run.add(box(0.32, 6.2, 0.32, COLORS.wood, x, 3.1, RUN.z0)));
run.add(box(0.32, 6.2, 0.32, COLORS.wood, 10, 3.1, 0));
// top rails
run.add(box(11.3, 0.25, 0.25, COLORS.wood, 4.5, 6.05, RUN.z1));
run.add(box(11.3, 0.25, 0.25, COLORS.wood, 4.5, 6.05, RUN.z0));
run.add(box(0.25, 0.25, 7.3, COLORS.wood, 10, 6.05, 0));
run.add(box(0.25, 0.25, 7.3, COLORS.wood, -1, 6.05, 0));
// bottom boards
run.add(box(GATE.x0 + 1, 0.4, 0.12, COLORS.woodDark, (GATE.x0 - 1) / 2, 0.2, RUN.z1 + 0.1));
run.add(box(10 - GATE.x1, 0.4, 0.12, COLORS.woodDark, (GATE.x1 + 10) / 2, 0.2, RUN.z1 + 0.1));
run.add(box(11, 0.4, 0.12, COLORS.woodDark, 4.5, 0.2, RUN.z0 - 0.1));
run.add(box(0.12, 0.4, 7, COLORS.woodDark, 10.1, 0.2, 0));

// mesh walls
meshPanel(GATE.x0 + 1, 6, (GATE.x0 - 1) / 2, 3, RUN.z1, 0, run);
meshPanel(10 - GATE.x1, 6, (GATE.x1 + 10) / 2, 3, RUN.z1, 0, run);
meshPanel(11, 6, 4.5, 3, RUN.z0, 0, run);
meshPanel(7, 6, 10, 3, 0, Math.PI / 2, run);
meshPanel(1.5, 6, -1, 3, 2.75, Math.PI / 2, run);
meshPanel(1.5, 6, -1, 3, -2.75, Math.PI / 2, run);
meshPanel(4, 1.85, -1, 0.93, 0, Math.PI / 2, run);

// gate, hinged at GATE.x0
const gate = tagPart(new THREE.Group(), "gate");
gate.position.set(GATE.x0, 0, RUN.z1 + 0.05);
scene.add(gate);
{
  const w = GATE.x1 - GATE.x0 - 0.2;
  gate.add(box(0.2, 5.6, 0.2, COLORS.wood, 0.2, 2.9, 0));
  gate.add(box(0.2, 5.6, 0.2, COLORS.wood, w, 2.9, 0));
  gate.add(box(w, 0.2, 0.2, COLORS.wood, w / 2 + 0.1, 0.2, 0));
  gate.add(box(w, 0.2, 0.2, COLORS.wood, w / 2 + 0.1, 5.6, 0));
  const brace = box(Math.hypot(w, 5.2), 0.16, 0.16, COLORS.wood, w / 2 + 0.1, 2.9, 0);
  brace.rotation.z = Math.atan2(5.2, w);
  gate.add(brace);
  meshPanel(w, 5.4, w / 2 + 0.1, 2.9, -0.02, 0, gate);
}
const latchStrong = new THREE.Group();
const latchWeak = new THREE.Group();
gate.add(latchStrong, latchWeak);
{
  const x = GATE.x1 - GATE.x0 - 0.15;
  // two-step: spring bolt housing, bolt and a carabiner
  latchStrong.add(box(0.55, 0.22, 0.12, 0x3b3b3b, x - 0.2, 3.5, 0.17));
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), mat(0x777777, { metalness: 0.6 }));
  bolt.rotation.z = Math.PI / 2;
  bolt.position.set(x + 0.15, 3.5, 0.2);
  latchStrong.add(bolt);
  const clip = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.03, 6, 14), mat(0xc68f2e, { metalness: 0.5 }));
  clip.position.set(x + 0.32, 3.36, 0.22);
  latchStrong.add(clip);
  // hook and eye
  const hook = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.025, 6, 12, Math.PI * 1.3), mat(0x888888, { metalness: 0.6 }));
  hook.position.set(x + 0.1, 3.5, 0.17);
  latchWeak.add(hook);
  latchWeak.add(box(0.06, 0.06, 0.12, 0x888888, x - 0.05, 3.5, 0.14));
}

// run roof (corrugated panels)
const roofRun = tagPart(new THREE.Group(), "roof");
scene.add(roofRun);
for (let i = 0; i < 4; i++) {
  const p = box(2.85, 0.06, 7.4, COLORS.metal, -0.1 + i * 2.8 + 1.4, 6.25, 0, { roughness: 0.45, metalness: 0.35 });
  roofRun.add(p);
  for (let r = 0; r < 6; r++) {
    roofRun.add(box(0.08, 0.06, 7.4, 0x9d998f, -0.1 + i * 2.8 + 0.3 + r * 0.46, 6.31, 0));
  }
}

// apron: flat wire around the run, 2 ft out
const apron = tagPart(new THREE.Group(), "apron");
scene.add(apron);
function apronStrip(w, d, x, z) {
  const g = new THREE.PlaneGeometry(w, d);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d);
  const m = new THREE.Mesh(g, apronMat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(x, 0.03, z);
  apron.add(m);
}
apronStrip(13, 2, 4.5, RUN.z1 + 1.05);
apronStrip(13, 2, 4.5, RUN.z0 - 1.05);
apronStrip(2, 7, 11.05, 0);

/* ------------------------------------------------------------------ */
/* Animals                                                             */
/* Every model faces +z.                                               */
/* ------------------------------------------------------------------ */

function ellipsoid(r, sx, sy, sz, color, x, y, z, detail = 1) {
  const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, detail), mat(color));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
function cone(r, h, color, x, y, z, rx = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6), mat(color));
  m.position.set(x, y, z);
  m.rotation.x = rx;
  m.rotation.z = rz;
  m.castShadow = true;
  return m;
}

const HEN_COLORS = [0xc7782f, 0x2e2b29, 0xf1ebdf, 0x8a4a2a, 0xd9b26a, 0x6d5a48];

function makeHen(color) {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(ellipsoid(0.42, 1, 0.9, 1.25, color, 0, 0.62, 0));
  const tail = cone(0.24, 0.6, color, 0, 0.95, -0.48, -0.7);
  body.add(tail);
  const head = new THREE.Group();
  head.position.set(0, 1.08, 0.42);
  body.add(head);
  head.add(ellipsoid(0.2, 1, 1.05, 1, color, 0, 0, 0));
  head.add(cone(0.06, 0.18, 0xe0a72e, 0, -0.02, 0.24, Math.PI / 2));
  head.add(box(0.06, 0.14, 0.22, 0xc0392b, 0, 0.21, 0.03));
  head.add(ellipsoid(0.05, 1, 1.4, 1, 0xc0392b, 0, -0.17, 0.14, 0));
  [-0.09, 0.09].forEach((x) => head.add(ellipsoid(0.025, 1, 1, 1, 0x111111, x * 1.9, 0.04, 0.12, 0)));
  [-0.13, 0.13].forEach((x) => body.add(box(0.05, 0.34, 0.05, 0xe0a72e, x, 0.17, 0.05)));
  g.userData = { body, head, phase: Math.random() * 10, mode: "idle", speed: 1.4 };
  return g;
}

function makeRaccoon() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.45;
  g.add(body);
  body.add(ellipsoid(0.5, 0.95, 0.85, 1.45, 0x7f7c77, 0, 0.1, 0));
  const head = new THREE.Group();
  head.position.set(0, 0.35, 0.78);
  body.add(head);
  head.add(ellipsoid(0.33, 1.1, 0.9, 1, 0x8b8882, 0, 0, 0));
  head.add(ellipsoid(0.2, 1.9, 0.55, 0.6, 0x2a2826, 0, 0.04, 0.2, 0));
  head.add(cone(0.15, 0.36, 0xd8d4cc, 0, -0.06, 0.38, Math.PI / 2));
  head.add(ellipsoid(0.05, 1, 1, 1, 0x111111, 0, -0.04, 0.56, 0));
  head.add(cone(0.1, 0.2, 0x55524d, -0.2, 0.3, -0.05));
  head.add(cone(0.1, 0.2, 0x55524d, 0.2, 0.3, -0.05));
  for (let i = 0; i < 6; i++) {
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(0.17 - i * 0.012, 0.18 - i * 0.012, 0.2, 8), mat(i % 2 ? 0x2a2826 : 0x9b978f));
    seg.rotation.x = -1.1;
    seg.position.set(0, 0.06 + i * 0.07, -0.72 - i * 0.16);
    seg.castShadow = true;
    body.add(seg);
  }
  [[-0.28, 0.45], [0.28, 0.45], [-0.28, -0.45], [0.28, -0.45]].forEach(([x, z]) =>
    body.add(box(0.14, 0.4, 0.14, 0x2a2826, x, -0.3, z))
  );
  g.userData = { body, head, kind: "raccoon" };
  g.visible = false;
  return g;
}

function makeFox() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.95;
  g.add(body);
  body.add(ellipsoid(0.45, 0.8, 0.8, 1.6, 0xc8642a, 0, 0, 0));
  body.add(ellipsoid(0.3, 0.9, 0.8, 1, 0xf1e6d6, 0, -0.12, 0.45));
  const head = new THREE.Group();
  head.position.set(0, 0.35, 0.85);
  body.add(head);
  head.add(ellipsoid(0.28, 1, 0.9, 1, 0xc8642a, 0, 0, 0));
  head.add(cone(0.14, 0.5, 0xc8642a, 0, -0.06, 0.38, Math.PI / 2));
  head.add(ellipsoid(0.05, 1, 1, 1, 0x111111, 0, -0.06, 0.64, 0));
  head.add(cone(0.11, 0.3, 0x3a2416, -0.15, 0.3, -0.02));
  head.add(cone(0.11, 0.3, 0x3a2416, 0.15, 0.3, -0.02));
  const tail = new THREE.Group();
  tail.position.set(0, 0.05, -0.75);
  tail.rotation.x = -2.6;
  body.add(tail);
  tail.add(ellipsoid(0.22, 1, 1, 2.6, 0xc8642a, 0, 0, 0.45));
  tail.add(ellipsoid(0.13, 1, 1, 1.4, 0xf4efe6, 0, 0, 1.0));
  [[-0.2, 0.45], [0.2, 0.45], [-0.2, -0.45], [0.2, -0.45]].forEach(([x, z]) =>
    body.add(box(0.12, 0.85, 0.12, 0x2e1c12, x, -0.55, z))
  );
  g.userData = { body, head, kind: "fox" };
  g.visible = false;
  return g;
}

function makeWeasel() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.2;
  g.add(body);
  body.add(ellipsoid(0.16, 1, 1, 4.2, 0x7a5130, 0, 0.04, 0));
  body.add(ellipsoid(0.12, 1, 0.8, 3.4, 0xefe0bf, 0, -0.04, 0.05));
  const head = new THREE.Group();
  head.position.set(0, 0.08, 0.72);
  body.add(head);
  head.add(ellipsoid(0.15, 1, 0.85, 1.3, 0x7a5130, 0, 0, 0));
  head.add(ellipsoid(0.03, 1, 1, 1, 0x111111, 0, 0, 0.2, 0));
  body.add(ellipsoid(0.07, 1, 1, 3, 0x4a2f1b, 0, 0.06, -0.85));
  g.userData = { body, head, kind: "weasel" };
  g.visible = false;
  return g;
}

function makeHawk() {
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  body.add(ellipsoid(0.35, 0.9, 0.8, 1.6, 0x6e4b2e, 0, 0, 0));
  body.add(ellipsoid(0.26, 0.8, 0.6, 1.3, 0xe9dcc4, 0, -0.12, 0.1));
  body.add(ellipsoid(0.22, 1, 1, 1.1, 0x5b3d25, 0, 0.12, 0.58));
  body.add(cone(0.07, 0.2, 0xe0a72e, 0, 0.08, 0.86, Math.PI / 2));
  const tailShape = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.9, 3), mat(0x8a3f22));
  tailShape.rotation.x = -Math.PI / 2;
  tailShape.scale.set(1, 1, 0.2);
  tailShape.position.set(0, 0, -0.85);
  body.add(tailShape);
  const wings = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.25, 0.08, 0.05);
    const wing = box(1.7, 0.06, 0.75, 0x6e4b2e, side * 0.85, 0, 0);
    const tip = box(0.7, 0.05, 0.5, 0x4a311e, side * 1.9, 0, -0.1);
    pivot.add(wing, tip);
    body.add(pivot);
    wings.push({ pivot, side });
  });
  g.userData = { body, wings, kind: "hawk" };
  g.visible = false;
  return g;
}

const hens = HEN_COLORS.map((c) => {
  const h = makeHen(c);
  scene.add(h);
  return h;
});
const raccoon = makeRaccoon();
const fox = makeFox();
const weasel = makeWeasel();
const hawk = makeHawk();
scene.add(raccoon, fox, weasel, hawk);
const PRED = { raccoon, fox, weasel, hawk };

/* ------------------------------------------------------------------ */
/* Effects                                                             */
/* ------------------------------------------------------------------ */

const particles = [];
function burst(pos, color, count = 14, speed = 2.2, size = 0.12, gravity = 4) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size * 0.4, size), mat(color));
    m.position.copy(pos);
    const v = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.4 + 0.4, (Math.random() - 0.5) * 2).multiplyScalar(speed);
    scene.add(m);
    particles.push({ m, v, life: 1.4 + Math.random() * 0.6, gravity, spin: Math.random() * 6 });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.v.y -= p.gravity * dt;
    p.m.position.addScaledVector(p.v, dt);
    p.m.rotation.x += p.spin * dt;
    p.m.rotation.z += p.spin * dt;
    if (p.m.position.y < 0.03) {
      p.m.position.y = 0.03;
      p.v.multiplyScalar(0.5);
    }
    if (p.life <= 0) {
      scene.remove(p.m);
      p.m.geometry.dispose();
      particles.splice(i, 1);
    }
  }
}

const hole = new THREE.Mesh(new THREE.CircleGeometry(0.8, 14), mat(0x3a2a1a));
hole.rotation.x = -Math.PI / 2;
hole.position.set(5, 0.035, RUN.z0);
hole.visible = false;
scene.add(hole);

// a box around the selected or tested part
const helpers = [];
function flashPart(key, color, seconds = 1.6) {
  const obj = partObjects[key];
  if (!obj) return;
  const h = new THREE.BoxHelper(obj, color);
  h.material.depthTest = false;
  h.renderOrder = 10;
  scene.add(h);
  helpers.push({ h, obj, life: seconds });
}
let selectedHelper = null;

/* ------------------------------------------------------------------ */
/* Tasks: tiny promise-based animation runner                          */
/* ------------------------------------------------------------------ */

let tasks = [];
const CANCELLED = Symbol("cancelled");
function addTask(step) {
  const runId = state.run;
  return new Promise((resolve, reject) => {
    tasks.push({ step, resolve, reject, runId });
  });
}
function cancelAll() {
  state.run++;
  const old = tasks;
  tasks = [];
  old.forEach((t) => t.reject(CANCELLED));
}
function updateTasks(dt) {
  const list = tasks.slice();
  for (const t of list) {
    if (t.runId !== state.run) continue;
    if (t.step(dt)) {
      tasks.splice(tasks.indexOf(t), 1);
      t.resolve();
    }
  }
}
function wait(seconds) {
  let t = 0;
  return addTask((dt) => (t += dt) >= seconds);
}
function tween(seconds, fn) {
  let t = 0;
  return addTask((dt) => {
    t = Math.min(seconds, t + dt);
    const k = t / seconds;
    fn(k * k * (3 - 2 * k));
    return t >= seconds;
  });
}
const _v = new THREE.Vector3();
function moveTo(obj, points, speed, face = true) {
  let i = 0;
  const pts = points.map((p) => (p.isVector3 ? p.clone() : new THREE.Vector3(...p)));
  obj.userData.moving = true;
  return addTask((dt) => {
    let budget = speed * dt;
    while (budget > 0 && i < pts.length) {
      _v.subVectors(pts[i], obj.position);
      const d = _v.length();
      if (face && Math.hypot(_v.x, _v.z) > 0.02) {
        const target = Math.atan2(_v.x, _v.z);
        obj.rotation.y = lerpAngle(obj.rotation.y, target, Math.min(1, dt * 10));
      }
      if (d <= budget) {
        obj.position.copy(pts[i]);
        budget -= d;
        i++;
      } else {
        obj.position.addScaledVector(_v, budget / d);
        budget = 0;
      }
    }
    if (i >= pts.length) {
      obj.userData.moving = false;
      return true;
    }
    return false;
  });
}
function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
function faceTo(obj, angle, seconds = 0.35) {
  const a0 = obj.rotation.y;
  return tween(seconds, (k) => (obj.rotation.y = lerpAngle(a0, angle, k)));
}

/* ------------------------------------------------------------------ */
/* Time of day                                                         */
/* ------------------------------------------------------------------ */

const SKY_DAY = new THREE.Color(0xcfe3e0);
const SKY_NIGHT = new THREE.Color(0x1a2236);
const SKY_DUSK = new THREE.Color(0xe9a56b);
const SUN_COLOR = new THREE.Color(0xfff1d6);
const MOON_COLOR = new THREE.Color(0x9db3ff);
const _c = new THREE.Color();
const sky = new THREE.Color();

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function setHour(h) {
  h = ((h % 24) + 24) % 24;
  state.hour = h;
  const day = smooth(5.6, 7.4, h) * (1 - smooth(19.2, 21, h));
  const dusk = Math.exp(-((h - 20) ** 2) / 0.5) + Math.exp(-((h - 6.4) ** 2) / 0.4);
  sky.copy(SKY_NIGHT).lerp(SKY_DAY, day).lerp(SKY_DUSK, Math.min(0.55, dusk * 0.55));
  scene.background = sky;
  scene.fog.color.copy(sky);
  hemi.intensity = 0.32 + 0.95 * day;
  hemi.color.copy(_c.set(0x8ea2d0).lerp(new THREE.Color(0xeaf4f0), day));
  const ang = ((h - 6) / 14) * Math.PI;
  const sunPos = new THREE.Vector3(Math.cos(ang) * 30, Math.max(4, Math.sin(ang) * 32), 14);
  const moonPos = new THREE.Vector3(-14, 26, 16);
  sun.position.copy(moonPos.lerp(sunPos, day));
  sun.color.copy(_c.copy(MOON_COLOR).lerp(SUN_COLOR, day));
  sun.intensity = 0.55 + 1.9 * day;
  glow.intensity = (1 - day) * 9;
  stars.material.opacity = (1 - day) * 0.9;
  stage.classList.toggle("is-night", day < 0.35);
  $("labClock").textContent = clockText(h);
}

function clockTo(h, seconds) {
  const h0 = state.hour;
  let h1 = h;
  while (h1 < h0) h1 += 24;
  return tween(seconds, (k) => setHour(h0 + (h1 - h0) * k));
}

/* ------------------------------------------------------------------ */
/* Scene state                                                         */
/* ------------------------------------------------------------------ */

function setDoor(open, seconds = 0) {
  state.doorOpen = open;
  const y = open ? 4.2 : 2.82;
  if (!seconds) {
    doorPanel.position.y = y;
    return Promise.resolve();
  }
  const y0 = doorPanel.position.y;
  return tween(seconds, (k) => (doorPanel.position.y = y0 + (y - y0) * k));
}

function setGate(open, seconds = 0) {
  state.gateOpen = open;
  const r = open ? -1.45 : 0;
  if (!seconds) {
    gate.rotation.y = r;
    return Promise.resolve();
  }
  const r0 = gate.rotation.y;
  return tween(seconds, (k) => (gate.rotation.y = r0 + (r - r0) * k));
}

function applyDefenseVisuals() {
  const m = state.def.mesh ? clothMat : wireMat;
  meshPanels.forEach((p) => (p.material = m));
  apron.visible = state.def.apron;
  roofRun.visible = state.def.roof;
  latchStrong.visible = state.def.latch;
  latchWeak.visible = !state.def.latch;
  ventMesh.visible = state.def.gaps;
  ventShadow.visible = !state.def.gaps;
  applyCutaway();
}

function applyCutaway() {
  const show = !state.cutaway;
  frontWall.visible = show;
  frontTrim.visible = show;
  windowGroup.visible = show;
  ventGroup.visible = show;
  roofFront.visible = show;
}

function randomRunSpot() {
  // keep clear of the ramp and the walls
  for (;;) {
    const x = 0.2 + Math.random() * 9.2;
    const z = -2.8 + Math.random() * 5.6;
    if (x < 3.6 && Math.abs(z) < 1) continue;
    return new THREE.Vector3(x, 0, z);
  }
}
function roostSpot(i) {
  return new THREE.Vector3(-5.5 + i * 0.72, ROOST.y - 0.12, ROOST.z);
}

function restoreHens() {
  hens.forEach((h) => {
    if (h.parent !== scene) scene.attach(h);
    h.visible = true;
    h.scale.setScalar(1);
    h.rotation.set(0, 0, 0);
    h.userData.mode = "idle";
    h.userData.gone = false;
  });
  state.safe = HEN_COUNT;
  updateHens();
}
function placeHensInRun() {
  hens.forEach((h) => {
    if (h.userData.gone) return;
    h.position.copy(randomRunSpot());
    h.rotation.y = Math.random() * Math.PI * 2;
    h.userData.mode = "wander";
    h.userData.target = randomRunSpot();
    h.userData.pause = Math.random() * 2;
  });
}
function placeHensOnRoost() {
  hens.forEach((h, i) => {
    if (h.userData.gone) return;
    h.position.copy(roostSpot(i));
    h.rotation.y = Math.PI;
    h.userData.mode = "roost";
  });
}
function hidePredators() {
  Object.values(PRED).forEach((p) => {
    p.visible = false;
    p.rotation.set(0, 0, 0);
    p.userData.body.rotation.set(0, 0, 0);
    p.userData.body.position.x = 0;
    p.position.set(0, -10, 0);
  });
  hole.visible = false;
}

function loseHen(hen, where) {
  if (hen.userData.gone) return;
  hen.userData.gone = true;
  hen.userData.mode = "taken";
  const pos = where || hen.getWorldPosition(new THREE.Vector3());
  burst(pos.clone().setY(pos.y + 0.6), HEN_COLORS[hens.indexOf(hen)], 18, 1.6, 0.14, 1.6);
  state.safe = Math.max(0, state.safe - 1);
  updateHens();
}
function nearestHen(pos, filter = () => true) {
  let best = null;
  let bd = Infinity;
  hens.forEach((h) => {
    if (h.userData.gone || !filter(h)) return;
    const d = h.position.distanceTo(pos);
    if (d < bd) {
      bd = d;
      best = h;
    }
  });
  return best;
}

/* ------------------------------------------------------------------ */
/* Hen movement between run and roost                                  */
/* ------------------------------------------------------------------ */

async function hensGoIn() {
  const alive = hens.filter((h) => !h.userData.gone);
  const jobs = alive.map(async (h, n) => {
    h.userData.mode = "walk";
    await wait(n * 0.35);
    const i = hens.indexOf(h);
    await moveTo(h, [RAMP_BOTTOM.clone().setX(RAMP_BOTTOM.x + 0.6), RAMP_BOTTOM, RAMP_TOP, [-1.8, 2.12, 0]], 2.4);
    await moveTo(h, [roostSpot(i).setY(2.12), roostSpot(i)], 3);
    h.rotation.y = Math.PI;
    h.userData.mode = "roost";
  });
  await Promise.all(jobs);
}

async function hensGoOut() {
  const alive = hens.filter((h) => !h.userData.gone);
  const jobs = alive.map(async (h, n) => {
    h.userData.mode = "walk";
    await wait(n * 0.35);
    await moveTo(h, [[-1.8, 2.12, 0], RAMP_TOP, RAMP_BOTTOM, randomRunSpot()], 2.4);
    h.userData.mode = "wander";
    h.userData.target = randomRunSpot();
    h.userData.pause = Math.random() * 2;
  });
  await Promise.all(jobs);
}

function updateHensIdle(dt, t) {
  hens.forEach((h) => {
    const u = h.userData;
    if (!h.visible) return;
    if (u.mode === "wander") {
      if (u.pause > 0) {
        u.pause -= dt;
        u.head.rotation.x = Math.max(0, Math.sin(t * 6 + u.phase)) * 0.9; // pecking
      } else {
        _v.subVectors(u.target, h.position);
        const d = _v.length();
        if (d < 0.1) {
          u.pause = 1 + Math.random() * 3;
          u.target = randomRunSpot();
        } else {
          h.position.addScaledVector(_v, Math.min(1, (u.speed * dt) / d));
          h.rotation.y = lerpAngle(h.rotation.y, Math.atan2(_v.x, _v.z), Math.min(1, dt * 8));
          u.head.rotation.x = 0;
        }
      }
    }
    const walking = u.mode === "walk" || (u.mode === "wander" && u.pause <= 0);
    u.body.position.y = walking ? Math.abs(Math.sin(t * 12 + u.phase)) * 0.06 : 0;
    if (u.mode === "roost") {
      u.head.rotation.x = 0.25 + Math.sin(t * 0.8 + u.phase) * 0.05;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Predator attacks                                                    */
/* ------------------------------------------------------------------ */

function show(p, pos) {
  p.position.copy(pos.isVector3 ? pos : new THREE.Vector3(...pos));
  p.visible = true;
}

async function hawkAttack() {
  const center = new THREE.Vector3(4.5, 22, 0);
  show(hawk, [-40, 30, -25]);
  hawk.userData.flap = 1;
  logLine("A hawk is circling over the run.");
  await moveTo(hawk, [[-12, 24, -10], center.clone().add(new THREE.Vector3(-9, 0, 0))], 16);
  const circle = [];
  for (let a = Math.PI; a < Math.PI * 3.2; a += 0.3) circle.push([center.x + Math.cos(a) * 9, center.y - (a - Math.PI) * 0.6, center.z + Math.sin(a) * 9]);
  hawk.userData.flap = 0.25;
  await moveTo(hawk, circle, 9);
  const target = nearestHen(new THREE.Vector3(5, 0, 0), (h) => h.userData.mode === "wander");
  if (!state.def.roof && target) {
    hawk.userData.flap = 0;
    target.userData.mode = "frozen";
    const tp = target.position.clone();
    await moveTo(hawk, [tp.clone().add(new THREE.Vector3(0, 3, 2)), tp.clone().setY(1.1)], 18);
    hawk.attach(target);
    loseHen(target, tp);
    flashPart("roof", 0xd2502d);
    toast("With no roof on the run, the hawk dropped right in.", "bad");
    logLine("The hawk took a hen from the open-top run.", "bad");
    hawk.userData.flap = 1.4;
    await moveTo(hawk, [[tp.x + 6, 10, tp.z + 4], [40, 34, 30]], 12);
    target.visible = false;
    completeStep("hawk");
  } else {
    await moveTo(hawk, [[4.5, 9, 0], [6, 8.5, 1]], 14);
    flashPart("roof", 0x3f8f4a);
    toast("The hawk can't get past the roof. It gives up.", "good");
    logLine("The hawk swooped low, met the run roof and left.", "good");
    hawk.userData.flap = 1.2;
    await moveTo(hawk, [[14, 16, 8], [40, 34, 30]], 13);
  }
  hawk.visible = false;
}

async function foxAttack() {
  show(fox, [22, 0, -16]);
  logLine("A fox is sniffing along the back of the run.");
  await moveTo(fox, [[12, 0, -7], [5, 0, RUN.z0 - 1.35]], 5);
  await faceTo(fox, 0);
  fox.userData.digging = true;
  const digAt = new THREE.Vector3(5, 0.2, RUN.z0 - 0.7);
  for (let i = 0; i < 5; i++) {
    burst(digAt, 0x6b4d2e, 6, 1.6, 0.12, 6);
    await wait(0.35);
  }
  if (state.def.apron) {
    fox.userData.digging = false;
    flashPart("apron", 0x3f8f4a);
    toast("The fox hit the wire apron. It can't dig past it.", "good");
    logLine("The fox dug at the wall, hit the apron and gave up.", "good");
    await wait(0.8);
    await moveTo(fox, [[12, 0, -10], [24, 0, -18]], 6);
    fox.visible = false;
    return;
  }
  for (let i = 0; i < 4; i++) {
    burst(digAt, 0x6b4d2e, 8, 1.8, 0.12, 6);
    await wait(0.3);
  }
  fox.userData.digging = false;
  hole.visible = true;
  flashPart("run", 0xd2502d);
  toast("No apron, so the fox dug straight under the wall.", "bad");
  logLine("The fox dug under the run wall.", "bad");
  await moveTo(fox, [[5, -1.4, RUN.z0 - 0.3], [5, -1.4, RUN.z0 + 0.6], [5, 0, RUN.z0 + 1.2]], 4, false);
  const target = nearestHen(fox.position, (h) => h.userData.mode === "wander");
  if (target) {
    target.userData.mode = "frozen";
    await moveTo(fox, [target.position.clone().add(new THREE.Vector3(0, 0, -0.6))], 7);
    fox.attach(target);
    loseHen(target, target.position.clone());
    logLine("The fox took a hen through its tunnel.", "bad");
    await moveTo(fox, [[5, 0, RUN.z0 + 1.2], [5, -1.4, RUN.z0 + 0.6], [5, -1.4, RUN.z0 - 0.3], [5, 0, RUN.z0 - 1.4], [16, 0, -14], [26, 0, -20]], 6);
    target.visible = false;
    completeStep("dig");
  } else {
    await moveTo(fox, [[5, 0, RUN.z0 + 1.2], [5, -1.4, RUN.z0 + 0.6], [5, -1.4, RUN.z0 - 0.3], [5, 0, RUN.z0 - 1.4], [26, 0, -20]], 6);
  }
  fox.visible = false;
}

function reachArm(from, to, seconds) {
  const arm = new THREE.Group();
  const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 1, 6), mat(0x55524d));
  limb.position.y = 0.5;
  const paw = ellipsoid(0.1, 1, 0.7, 1.2, 0x2a2826, 0, 1, 0, 0);
  arm.add(limb, paw);
  arm.position.copy(from);
  arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.subVectors(to, from).normalize());
  const len = from.distanceTo(to);
  arm.scale.set(1, 0.01, 1);
  scene.add(arm);
  return { arm, extend: () => tween(seconds, (k) => arm.scale.set(1, Math.max(0.01, k * len), 1)), retract: () => tween(seconds, (k) => arm.scale.set(1, Math.max(0.01, (1 - k) * len), 1)) };
}

async function standUp(p, up = true, seconds = 0.4) {
  const b = p.userData.body;
  const r0 = b.rotation.x;
  const r1 = up ? -1.15 : 0;
  await tween(seconds, (k) => (b.rotation.x = r0 + (r1 - r0) * k));
}

async function raccoonAttack() {
  show(raccoon, [-18, 0, 16]);
  logLine("A raccoon is checking the coop.");
  // 1. the window, right by the roost
  await moveTo(raccoon, [[-8, 0, 8], [WINDOW.x, 0, 3.3], [WINDOW.x, 1.55, 2.55]], 4.5);
  await faceTo(raccoon, Math.PI);
  await standUp(raccoon, true);
  const roosting = (h) => h.userData.mode === "roost";
  if (!state.def.mesh) {
    const target = nearestHen(new THREE.Vector3(WINDOW.x, ROOST.y, ROOST.z), roosting);
    if (target) {
      const from = new THREE.Vector3(WINDOW.x, 3.75, 2.35);
      const to = target.position.clone().add(new THREE.Vector3(0, 0.7, 0.2));
      const r = reachArm(from, to, 0.5);
      await r.extend();
      flashPart("window", 0xd2502d);
      toast("Chicken wire: the raccoon reached through and grabbed a roosting hen.", "bad");
      logLine("The raccoon reached through the chicken wire on the window.", "bad");
      loseHen(target, target.position.clone());
      target.visible = false;
      await r.retract();
      scene.remove(r.arm);
      completeStep("reach");
      await standUp(raccoon, false);
      await moveTo(raccoon, [[WINDOW.x, 0, 3.6], [-20, 0, 18]], 5);
      raccoon.visible = false;
      return;
    }
  }
  const r = reachArm(new THREE.Vector3(WINDOW.x, 3.75, 2.35), new THREE.Vector3(WINDOW.x, 4.2, 2.05), 0.35);
  await r.extend();
  await r.retract();
  scene.remove(r.arm);
  flashPart("window", 0x3f8f4a, 1.2);
  logLine("The raccoon tried the window. Hardware cloth held.", "good");
  toast("Hardware cloth on the window: no way through.", "good", 2.2);
  await standUp(raccoon, false);

  // 2. the run gate
  let inRun = false;
  await moveTo(raccoon, [[WINDOW.x, 0, 3.4], [2, 0, 5.2], [GATE.x1 - 0.2, 0, RUN.z1 + 0.75]], 4.5);
  await faceTo(raccoon, Math.PI);
  await standUp(raccoon, true);
  await wait(0.6);
  if (!state.def.latch) {
    await setGate(true, 0.9);
    flashPart("gate", 0xd2502d);
    toast("A hook-and-eye latch is easy for clever raccoon hands.", "bad");
    logLine("The raccoon flipped the hook and opened the run gate.", "bad");
    completeStep("latch");
    await standUp(raccoon, false);
    await moveTo(raccoon, [[GATE.x1 + 0.3, 0, RUN.z1 + 1.2], [7.2, 0, RUN.z1 - 0.8]], 4);
    inRun = true;
  } else {
    await wait(0.6);
    flashPart("gate", 0x3f8f4a, 1.2);
    logLine("It fiddled with the gate. The two-step latch held.", "good");
    toast("The two-step latch held.", "good", 2.2);
    await standUp(raccoon, false);
  }

  // 3. over the top, if the run has no roof
  if (!inRun && !state.def.roof) {
    await moveTo(raccoon, [[10.4, 0, RUN.z1 + 0.5], [10.4, 6.4, RUN.z1 + 0.3], [9.6, 6.5, RUN.z1 - 0.4], [9, 0, 2.4]], 4, false);
    flashPart("roof", 0xd2502d);
    toast("No roof: the raccoon climbed the post and dropped into the run.", "bad");
    logLine("The raccoon climbed over the open top of the run.", "bad");
    inRun = true;
  }

  // 4. the pop door
  if (inRun) {
    await moveTo(raccoon, [[4.5, 0, 0.6], RAMP_BOTTOM.clone().setX(RAMP_BOTTOM.x + 0.8), RAMP_BOTTOM, RAMP_TOP], 4);
    if (!state.doorOpen) {
      await wait(0.8);
      flashPart("popdoor", 0x3f8f4a);
      toast("It got into the run, but the shut pop door stopped it.", "good");
      logLine("The raccoon got into the run, but the pop door was shut.", "good");
      await moveTo(raccoon, [RAMP_BOTTOM, [7.2, 0, 1]], 4);
    } else {
      flashPart("popdoor", 0xd2502d);
      const target = nearestHen(RAMP_TOP, roosting);
      await moveTo(raccoon, [[-1.9, 2.12, 0.2]], 3);
      if (target) {
        loseHen(target, target.position.clone());
        target.visible = false;
      }
      toast("The pop door was open, so it walked right into the coop.", "bad");
      logLine("The raccoon walked through the open pop door into the coop.", "bad");
      completeStep("door");
      await wait(0.8);
      await moveTo(raccoon, [RAMP_TOP, RAMP_BOTTOM, [7.2, 0, 1]], 4);
    }
    if (state.gateOpen) {
      await moveTo(raccoon, [[7.2, 0, RUN.z1 - 0.8], [GATE.x1 + 0.3, 0, RUN.z1 + 1.4], [-20, 0, 18]], 5);
    } else {
      await moveTo(raccoon, [[9.4, 0, 2.4], [9.6, 6.5, RUN.z1 - 0.4], [10.4, 6.4, RUN.z1 + 0.3], [10.4, 0, RUN.z1 + 0.6], [-20, 0, 18]], 4.5, false);
    }
  } else {
    if (!state.def.door) {
      toast("The pop door is open, but the raccoon couldn't get into the run. One more weak spot and it would.", "", 4.2);
      logLine("The pop door was open, but the raccoon never reached it.");
    }
    await moveTo(raccoon, [[3, 0, 7], [-20, 0, 18]], 5);
  }
  raccoon.visible = false;
}

async function weaselAttack() {
  show(weasel, [-18, 0, -8]);
  logLine("A weasel is running along the coop.");
  await moveTo(weasel, [[-9, 0, 3], [-7.2, 0, 2.5]], 6);
  // climb the corner to the vent
  weasel.userData.body.rotation.x = -Math.PI / 2;
  await moveTo(weasel, [[-7.2, 5.6, 2.3]], 4, false);
  weasel.userData.body.rotation.x = 0;
  weasel.rotation.y = Math.PI / 2;
  await moveTo(weasel, [[-5.4, 5.7, 2.2]], 3);
  await wait(0.5);
  const through = !state.def.gaps || !state.def.mesh;
  if (through) {
    await moveTo(weasel, [[-5.4, 5.7, 1.2]], 2, false);
    weasel.visible = false;
    const target = nearestHen(new THREE.Vector3(-5.4, ROOST.y, ROOST.z), (h) => h.userData.mode === "roost");
    await wait(0.6);
    if (target) {
      loseHen(target, target.position.clone());
      target.visible = false;
    }
    flashPart("vent", 0xd2502d);
    if (!state.def.gaps) {
      toast("An open gap under the roof is a door for a weasel.", "bad");
      logLine("The weasel slipped through the uncovered vent.", "bad");
      completeStep("gap");
    } else {
      toast("Chicken wire over the vent has openings a weasel can squeeze through.", "bad");
      logLine("The weasel squeezed through the chicken wire over the vent.", "bad");
    }
    await wait(0.6);
    weasel.visible = true;
    weasel.position.set(-5.4, 5.7, 1.2);
    await moveTo(weasel, [[-5.4, 5.7, 2.2], [-7.2, 5.6, 2.3], [-7.2, 0, 2.5], [-18, 0, -8]], 5, false);
  } else {
    await moveTo(weasel, [[-2.2, 5.7, 2.2]], 2.5);
    flashPart("vent", 0x3f8f4a);
    toast("Hardware cloth over the vent: not even a weasel fits.", "good");
    logLine("The weasel checked the vent. Hardware cloth held.", "good");
    await moveTo(weasel, [[-1.3, 5.7, 2.2], [-1.3, 0, 2.4], [6, 0, 12], [20, 0, 18]], 5, false);
  }
  weasel.visible = false;
}

/* ------------------------------------------------------------------ */
/* Scenarios                                                           */
/* ------------------------------------------------------------------ */

function allOn() {
  return DEFENSES.every((d) => state.def[d.key]);
}

async function guarded(fn) {
  if (state.busy) return;
  setBusy(true);
  try {
    await fn();
  } catch (err) {
    if (err !== CANCELLED) console.error(err);
  } finally {
    if (!tasks.length || tasks.every((t) => t.runId !== state.run)) setBusy(false);
  }
}

function runDay() {
  return guarded(async () => {
    const startedAllOn = allOn();
    $("labLog").innerHTML = "";
    hidePredators();
    restoreHens();
    setGate(false);
    placeHensOnRoost();
    setDoor(!state.def.door);
    setHour(6);
    logLine("Dawn. All six hens are on the roost.");
    await clockTo(6.6, 1);
    await setDoor(true, 0.6);
    logLine("You open the pop door and the hens head out.");
    await hensGoOut();
    await clockTo(12.4, 2.2);
    await hawkAttack();
    await clockTo(19.4, 2.4);
    await foxAttack();
    await clockTo(20.2, 1);
    logLine("Dusk. The hens head in to roost.");
    await hensGoIn();
    if (state.def.door) {
      await setDoor(false, 0.6);
      logLine("You shut the pop door.");
    } else {
      logLine("The pop door stays open tonight.", "bad");
    }
    await clockTo(23.2, 2);
    await raccoonAttack();
    await clockTo(2.3, 2);
    await weaselAttack();
    await clockTo(5.6, 1.6);
    const lost = HEN_COUNT - state.safe;
    if (lost === 0) {
      logLine("Morning. Every hen made it through.", "good");
      toast(startedAllOn ? "Every layer held. All six hens made it to morning." : "All six made it this time, but a weak spot is still waiting.", "good", 4);
      if (startedAllOn) completeStep("safe");
    } else {
      logLine(`Morning. ${lost} ${lost === 1 ? "hen was" : "hens were"} lost.`, "bad");
      toast(`${lost} ${lost === 1 ? "hen" : "hens"} lost. Find the weak spot and try again.`, "bad", 4);
    }
  });
}

function runSingle(key) {
  return guarded(async () => {
    hidePredators();
    restoreHens();
    setGate(false);
    if (key === "hawk" || key === "fox") {
      setHour(key === "hawk" ? 12.3 : 19.4);
      setDoor(true);
      placeHensInRun();
      await wait(0.6);
      await (key === "hawk" ? hawkAttack() : foxAttack());
    } else {
      setHour(key === "raccoon" ? 23 : 2);
      placeHensOnRoost();
      setDoor(!state.def.door);
      await wait(0.6);
      await (key === "raccoon" ? raccoonAttack() : weaselAttack());
    }
    if (state.safe === HEN_COUNT) logLine("No hens lost.", "good");
  });
}

function resetLesson() {
  cancelAll();
  setBusy(false);
  hidePredators();
  restoreHens();
  setGate(false);
  setDoor(true);
  setHour(10);
  placeHensInRun();
  $("labLog").innerHTML = "";
  toast("Reset. The hens are back in the run.", "", 1.8);
}

/* ------------------------------------------------------------------ */
/* Camera controls: drag to orbit, right-drag/WASD to pan, Q/E rotate   */
/* ------------------------------------------------------------------ */

const DEFAULT_VIEW = { target: new THREE.Vector3(1.2, 2.6, 0), radius: 31, theta: 0.62, phi: 1.08 };
const view = { target: DEFAULT_VIEW.target.clone(), radius: DEFAULT_VIEW.radius, theta: DEFAULT_VIEW.theta, phi: DEFAULT_VIEW.phi };
let flight = null;

function applyView() {
  view.phi = Math.min(1.47, Math.max(0.2, view.phi));
  view.radius = Math.min(70, Math.max(6, view.radius));
  const s = Math.sin(view.phi);
  camera.position.set(
    view.target.x + view.radius * s * Math.sin(view.theta),
    view.target.y + view.radius * Math.cos(view.phi),
    view.target.z + view.radius * s * Math.cos(view.theta)
  );
  camera.lookAt(view.target);
}

function flyTo(v) {
  flight = {
    t: 0,
    from: { target: view.target.clone(), radius: view.radius, theta: view.theta, phi: view.phi },
    to: { target: v.target.clone(), radius: v.radius ?? view.radius, theta: v.theta ?? view.theta, phi: v.phi ?? view.phi },
  };
}

function updateFlight(dt) {
  if (!flight) return;
  flight.t = Math.min(1, flight.t + dt / 0.7);
  const k = flight.t * flight.t * (3 - 2 * flight.t);
  view.target.lerpVectors(flight.from.target, flight.to.target, k);
  view.radius = flight.from.radius + (flight.to.radius - flight.from.radius) * k;
  view.theta = lerpAngle(flight.from.theta, flight.to.theta, k);
  view.phi = flight.from.phi + (flight.to.phi - flight.from.phi) * k;
  if (flight.t >= 1) flight = null;
}

function pan(dx, dy) {
  const s = view.radius * 0.0016;
  const right = new THREE.Vector3(Math.cos(view.theta), 0, -Math.sin(view.theta));
  const fwd = new THREE.Vector3(-Math.sin(view.theta), 0, -Math.cos(view.theta));
  view.target.addScaledVector(right, -dx * s).addScaledVector(fwd, dy * s);
  view.target.x = Math.min(30, Math.max(-30, view.target.x));
  view.target.z = Math.min(30, Math.max(-30, view.target.z));
}

canvas.tabIndex = 0;
const pointers = new Map();
let dragMode = null;
let downAt = null;
let pinch = null;

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  canvas.focus({ preventScroll: true });
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  flight = null;
  if (pointers.size === 1) {
    dragMode = e.button === 2 || e.shiftKey ? "pan" : "orbit";
    downAt = { x: e.clientX, y: e.clientY };
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    downAt = null;
  }
});
canvas.addEventListener("pointermove", (e) => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x;
  const dy = e.clientY - p.y;
  p.x = e.clientX;
  p.y = e.clientY;
  if (pointers.size === 2 && pinch) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    view.radius *= pinch.d / Math.max(1, d);
    pan(mx - pinch.mx, my - pinch.my);
    pinch = { d, mx, my };
  } else if (dragMode === "orbit") {
    view.theta -= dx * 0.006;
    view.phi -= dy * 0.006;
  } else if (dragMode === "pan") {
    pan(dx, dy);
  }
});
function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  pointers.delete(e.pointerId);
  if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 5 && e.button === 0) pick(e);
  downAt = null;
  if (pointers.size < 2) pinch = null;
  if (!pointers.size) dragMode = null;
}
canvas.addEventListener("pointerup", endPointer);
canvas.addEventListener("pointercancel", endPointer);
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    flight = null;
    view.radius *= Math.exp(e.deltaY * 0.0012);
  },
  { passive: false }
);

const keys = new Set();
canvas.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright", "+", "-", "="].includes(k)) {
    e.preventDefault();
    keys.add(k);
    flight = null;
  }
});
canvas.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener("blur", () => keys.clear());

function updateKeys(dt) {
  if (!keys.size) return;
  const step = 420 * dt;
  if (keys.has("w") || keys.has("arrowup")) pan(0, step);
  if (keys.has("s") || keys.has("arrowdown")) pan(0, -step);
  if (keys.has("a") || keys.has("arrowleft")) pan(step, 0);
  if (keys.has("d") || keys.has("arrowright")) pan(-step, 0);
  if (keys.has("q")) view.theta += 1.6 * dt;
  if (keys.has("e")) view.theta -= 1.6 * dt;
  if (keys.has("+") || keys.has("=")) view.radius *= 1 - dt;
  if (keys.has("-")) view.radius *= 1 + dt;
}

/* ----- picking parts ----- */

const raycaster = new THREE.Raycaster();
function pick(e) {
  const r = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(Object.values(partObjects), true);
  for (const hit of hits) {
    let o = hit.object;
    let visible = true;
    for (let p = o; p; p = p.parent) if (!p.visible) visible = false;
    if (!visible) continue;
    while (o && !o.userData.part) o = o.parent;
    if (o) {
      selectPart(o.userData.part, false);
      state.selectTab("tab-parts");
      return;
    }
  }
}

function selectPart(key, fly) {
  const part = PARTS.find((p) => p.key === key);
  if (!part) return;
  const extra =
    key === "roof" && !state.def.roof ? " (Switched off right now.)" :
    key === "apron" && !state.def.apron ? " (Switched off right now.)" : "";
  $("partDetail").innerHTML = "";
  const h = document.createElement("h3");
  h.textContent = part.name;
  const p = document.createElement("p");
  p.textContent = part.text + extra;
  $("partDetail").append(h, p);
  document.querySelectorAll("#partList button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.part === key)));
  if (selectedHelper) scene.remove(selectedHelper);
  selectedHelper = new THREE.BoxHelper(partObjects[key], 0xe8c06f);
  selectedHelper.material.depthTest = false;
  selectedHelper.renderOrder = 11;
  scene.add(selectedHelper);
  if (fly) {
    const b = new THREE.Box3().setFromObject(partObjects[key]);
    const c = b.getCenter(new THREE.Vector3());
    const size = b.getSize(new THREE.Vector3()).length();
    flyTo({ target: c, radius: Math.max(9, size * 2.2) });
  }
}

/* ------------------------------------------------------------------ */
/* Loop                                                                */
/* ------------------------------------------------------------------ */

function resize() {
  const w = stage.clientWidth;
  const h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

const clock = new THREE.Clock();
let elapsed = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  elapsed += dt;
  updateTasks(dt);
  updateHensIdle(dt, elapsed);
  updateParticles(dt);
  updateKeys(dt);
  updateFlight(dt);

  // predator idle motion
  const hw = hawk.userData;
  if (hawk.visible) {
    const amp = hw.flap ?? 0.5;
    hw.wings.forEach(({ pivot, side }) => (pivot.rotation.z = side * (Math.sin(elapsed * (6 + amp * 6)) * 0.55 * amp + 0.08)));
    hw.body.rotation.z = Math.sin(elapsed * 1.3) * 0.12;
  }
  [raccoon, fox, weasel].forEach((p) => {
    if (!p.visible) return;
    const u = p.userData;
    if (u.digging) u.body.position.x = Math.sin(elapsed * 30) * 0.05;
    else if (p.userData.moving) u.body.position.x = 0;
    u.head.rotation.y = Math.sin(elapsed * 2 + 1) * 0.25;
  });

  for (let i = helpers.length - 1; i >= 0; i--) {
    const f = helpers[i];
    f.life -= dt;
    f.h.update();
    f.h.visible = Math.floor(f.life * 6) % 2 === 0;
    if (f.life <= 0) {
      scene.remove(f.h);
      f.h.geometry.dispose();
      helpers.splice(i, 1);
    }
  }
  if (selectedHelper) selectedHelper.update();

  applyView();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------------ */
/* Start                                                               */
/* ------------------------------------------------------------------ */

buildPanel();
syncDefenses();
hidePredators();
restoreHens();
setDoor(true);
setGate(false);
setHour(10);
placeHensInRun();
resize();
requestAnimationFrame(frame);
}
