// Coop Lab lesson: "Fresh air without drafts".
// Set the vents, play a winter night and watch where the damp air goes.

import { createLab, THREE, rand, mat, clamp } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, makeCoop, setCombColor } from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 18,
  view: { target: [0, 4.2, 0], radius: 14, theta: 0.2, phi: 1.2, minRadius: 4 },
});
const { scene } = lab;

const coop = makeCoop({ w: 7, d: 4.4, h: 4.2, floorY: 2, x: 0, z: 0, window: false, roosts: [{ y: 2.2, z: 0.3, len: 5.6 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
coop.setCutaway(true);
const P = coop.parts;
const o = coop.o;
lab.tag(P.vents, "vents");
lab.tag(P.lowVents, "low");
lab.tag(P.roost, "roost");
lab.tag(P.bedding, "bedding");
lab.tag(P.roof, "ceiling");

const TEMPS = { mild: 35, cold: 15, frigid: -5 };
const state = { hens: [], rh: 55, frost: 0, draft: 0, puffs: [], streaks: [], night: false };

/* ----- hens ----- */
function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  const r = coop.roosts[0];
  const n = lab.values.hens;
  const gap = Math.min(0.75, (r.len - 0.6) / Math.max(1, n - 1));
  for (let i = 0; i < n; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    h.position.set(r.x0 + 0.3 + i * gap, r.y, r.z - 0.1);
    h.userData.mode = "roost";
    scene.add(h);
    state.hens.push(h);
  }
}

/* ----- damp air and drafts you can see ----- */
const puffMat = mat(0xffffff, { transparent: true, opacity: 0.55 });
for (let i = 0; i < 36; i++) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), puffMat);
  m.visible = false;
  m.userData = { life: 0, v: new THREE.Vector3(), noPick: true };
  scene.add(m);
  state.puffs.push(m);
}
const streakMat = mat(0xbfe3f5, { transparent: true, opacity: 0.8 });
for (let i = 0; i < 14; i++) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.03), streakMat);
  m.visible = false;
  m.userData = { life: 0, noPick: true };
  scene.add(m);
  state.streaks.push(m);
}
let puffClock = 0;
let streakClock = 0;
const top = o.floorY + o.h;

lab.onFrame((dt, t) => {
  state.hens.forEach((h) => updateHen(h, dt, t));
  if (!state.night) {
    state.puffs.forEach((p) => (p.visible = false));
    state.streaks.forEach((p) => (p.visible = false));
    return;
  }
  // breath rising off each hen
  puffClock -= dt;
  if (puffClock <= 0 && state.hens.length) {
    puffClock = 0.9 / state.hens.length;
    const p = state.puffs.find((q) => !q.visible);
    const h = state.hens[Math.floor(Math.random() * state.hens.length)];
    if (p) {
      p.visible = true;
      p.position.copy(h.position).add(new THREE.Vector3(0, 0.7, 0.2));
      p.userData.life = 4;
      p.userData.v.set(rand(-0.1, 0.1), 0.6, rand(-0.1, 0.1));
    }
  }
  const high = lab.values.high;
  state.puffs.forEach((p) => {
    if (!p.visible) return;
    const u = p.userData;
    u.life -= dt;
    p.position.addScaledVector(u.v, dt);
    if (p.position.y > top - 0.35) {
      if (high) {
        // out through the vents, front or back
        u.v.set(0, 0.15, Math.sign(p.position.z || 1) * 0.9);
      } else {
        // trapped under the roof
        p.position.y = top - 0.35;
        u.v.set(rand(-0.15, 0.15), 0, rand(-0.15, 0.15));
      }
    }
    if (Math.abs(p.position.z) > o.d / 2 + 0.4 || u.life <= 0) p.visible = false;
  });
  // cold air through low gaps and across the roost
  if (lab.values.low) {
    streakClock -= dt;
    if (streakClock <= 0) {
      streakClock = 0.25;
      const s = state.streaks.find((q) => !q.visible);
      if (s) {
        s.visible = true;
        s.position.set(rand(-1.5, 2.5), o.floorY + 0.55, -o.d / 2 - 0.2);
        s.rotation.y = Math.PI / 2;
        s.userData.life = 2.2;
      }
    }
  }
  state.streaks.forEach((s) => {
    if (!s.visible) return;
    s.userData.life -= dt;
    s.position.z += dt * 2.4;
    s.position.y = Math.min(coop.roosts[0].y + 0.4, s.position.y + dt * 1.0);
    if (s.userData.life <= 0 || s.position.z > o.d / 2) s.visible = false;
  });
});

/* ----- the numbers ----- */
function ventFactor() {
  return (lab.values.high ? 1 : 0.06) + (lab.values.low ? 0.45 : 0);
}
function targetRH() {
  return clamp(55 + lab.values.hens * 7 * (1 / (0.25 + ventFactor() * 2)), 0, 99);
}
function setFrost(k) {
  state.frost = k;
  P.ceiling.children.forEach((c) => (c.material.opacity = clamp(k, 0, 1) * 0.9));
}
function frostWord() {
  if (TEMPS[lab.values.temp] >= 32) return state.rh > 85 ? "Drips" : "None";
  return state.frost > 0.6 ? "Heavy" : state.frost > 0.15 ? "Light" : "None";
}
function combRisk() {
  const t = TEMPS[lab.values.temp];
  if (t > 25) return "Low";
  const damp = state.rh > 85;
  const draft = lab.values.low;
  if (damp && draft) return "High";
  if (damp || draft) return t < 5 ? "High" : "Some";
  return "Low";
}
function show() {
  const risk = combRisk();
  lab.readout([
    { label: "Humidity inside", value: `${Math.round(state.rh)}%`, tone: state.rh > 85 ? "bad" : state.rh < 76 ? "good" : "" },
    { label: "Frost on the ceiling", value: frostWord(), tone: frostWord() === "None" ? "good" : "bad" },
    { label: "Draft on the birds", value: lab.values.low ? "Yes" : "No", tone: lab.values.low ? "bad" : "good" },
    { label: "Frostbite risk", value: risk, tone: risk === "Low" ? "good" : "bad" },
  ]);
}

/* ----- play a night ----- */
async function playNight() {
  lab.clearLog();
  state.night = true;
  state.rh = 55;
  setFrost(0);
  state.hens.forEach((h) => {
    setCombColor(h, 0xc0392b);
    h.userData.fluff = 0;
  });
  const temp = TEMPS[lab.values.temp];
  lab.log(`Sunset. ${state.hens.length} hens on the roost, ${temp}°F outside tonight.`);
  const target = targetRH();
  let warned = false;
  await lab.tween(9, (k, lin) => {
    lab.setHour(18 + lin * 12.5);
    state.rh = 55 + (target - 55) * Math.min(1, lin * 1.6);
    if (temp < 32 && state.rh > 85) setFrost(Math.min(1, (state.rh - 85) / 12) * Math.min(1, lin * 1.4));
    if (temp < 32 && lab.values.low) state.hens.forEach((h) => (h.userData.fluff = Math.min(1, lin * 2)));
    if (!warned && state.rh > 85) {
      warned = true;
      lab.log(lab.values.high ? "Moisture is building faster than the vents can clear it." : "With the vents shut, all that breath has nowhere to go.", "bad");
    }
    show();
  });
  const risk = combRisk();
  if (risk !== "Low") {
    state.hens.forEach((h, i) => {
      if (i % (risk === "High" ? 1 : 2) === 0) setCombColor(h, 0x5a3a3a);
    });
  }
  state.night = false;
  lab.setHour(6.5);
  const frost = frostWord();
  if (frost === "Heavy" || frost === "Light") {
    lab.log("Morning. Frost on the underside of the roof, and damp bedding.", "bad");
    lab.toast("Frost inside means the coop is too damp. Hens put out a lot of water overnight, and it needs a way out up high.", "bad", 5);
    lab.complete("damp");
  } else if (frost === "Drips") {
    lab.log("Morning. Water dripping from the roof onto the bedding.", "bad");
    lab.toast("Too damp. On a colder night those drips would be frost. Open the vents up high.", "bad", 5);
    lab.complete("damp");
  }
  if (lab.values.low && temp < 32) {
    lab.log("Cold air came in low and blew right across the roost. Fluffed-up birds lose heat fast in a draft.", "bad");
    if (risk !== "Low") lab.log("Some combs have dark tips. That's frostbite starting.", "bad");
    lab.complete("draft");
    if (frost === "None") lab.toast("Dry air, but a cold draft on the birds. Open the vents up high and close the low gaps.", "bad", 5);
  }
  if (frost === "None" && !lab.values.low) {
    lab.log("Morning. Dry ceiling, dry bedding, warm birds.", "good");
    lab.toast("Fresh air up high, still air on the roost. That's the goal.", "good", 4);
    if (state.hens.length >= 6) lab.complete("right");
    if (temp < 0) lab.complete("frigid");
  }
  show();
}

function reset() {
  state.night = false;
  state.rh = 55;
  setFrost(0);
  lab.clearLog();
  lab.setHour(18);
  buildHens();
  show();
  lab.resetView();
}

lab.values.hens = 6;
buildHens();

lab.start({
  steps: [
    { id: "damp", title: "All shut up", text: "Close every vent and play a cold night. Look up at the ceiling in the morning." },
    { id: "draft", title: "A draft on the roost", text: "Open the low gaps on a cold night and watch where the air goes." },
    { id: "right", title: "Fresh air, no draft", text: "Find a setup that keeps 6 or more hens dry with no draft." },
    { id: "frigid", title: "Below zero", text: "Keep the same setup on a night below 0°F. Don't close the vents." },
  ],
  parts: [
    { key: "vents", name: "High vents", text: "Openings under the roof, above the roost. Warm, damp air rises and leaves here without blowing on the birds. Leave them open all winter, covered with hardware cloth." },
    { key: "low", name: "Low gaps", text: "Openings near the floor or at roost height let cold air blow across sleeping birds. Close these in winter." },
    { key: "roost", name: "Roost", text: "Birds fluff up and sit on their feet to stay warm. Still air around them matters more than warm air." },
    { key: "ceiling", name: "Underside of the roof", text: "Where frost forms in a damp coop. Frost or drops here mean more ventilation, not less." },
    { key: "bedding", name: "Bedding", text: "Damp bedding smells of ammonia and adds to the moisture. Keep it dry and topped up." },
  ],
  controls: [
    { type: "toggle", key: "high", name: "High vents", on: "Open above the roost", off: "Closed", value: false },
    { type: "toggle", key: "low", name: "Low gaps", on: "Open near the birds", off: "Closed", value: true },
    { type: "choice", key: "temp", name: "Tonight's low", value: "cold", options: [{ value: "mild", label: "35°F" }, { value: "cold", label: "15°F" }, { value: "frigid", label: "-5°F" }] },
    { type: "slider", key: "hens", name: "Hens", min: 2, max: 7, value: 6, format: (v) => String(v) },
  ],
  actions: [{ id: "playBtn", label: "Play a winter night", run: playNight }],
  onControl(key) {
    if (key === "high") coop.setVents(lab.values.high);
    if (key === "low") coop.setLowVents(lab.values.low);
    if (key === "hens") buildHens();
    state.rh = 55;
    setFrost(0);
    show();
  },
  cutaway: (on) => coop.setCutaway(!on),
  cutawayLabel: "Show front wall",
  reset,
});
coop.setVents(false);
coop.setLowVents(true);
show();
