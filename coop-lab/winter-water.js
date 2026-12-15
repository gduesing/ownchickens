// Coop Lab lesson: "Water that doesn't freeze".
// Pick a waterer, set the low for the night and see what is left to drink in the morning.

import { createLab, THREE, rand, clamp } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeWaterer, setWatererLevel, makeHeatedBase } from "./models.js";

const lab = createLab({
  env: "yard",
  hour: 18,
  view: { target: [2, 1.6, 1], radius: 17, theta: 0.5, phi: 1.1, minRadius: 3 },
});
const { scene } = lab;

const CX = -4;
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.5 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
const run = makeRun({ x0: -1, x1: 9, z0: -4, z1: 4, h: 6, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const runBounds = run.bounds;

const SPOT = new THREE.Vector3(4, 0, 1.2);
const waterer = makeWaterer();
waterer.position.copy(SPOT);
scene.add(waterer);
const spare = makeWaterer(0x3a7bd5);
spare.visible = false;
scene.add(spare);
const base = makeHeatedBase();
base.position.copy(SPOT);
scene.add(base);
// a cord running to an outdoor outlet on a post
const outletPost = new THREE.Group();
{
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3, 0.3), new THREE.MeshStandardMaterial({ color: 0x8a6a45 }));
  post.position.y = 1.5;
  const outlet = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.5, 0.2), new THREE.MeshStandardMaterial({ color: 0x8c8c8c }));
  outlet.position.set(0, 2.2, 0.22);
  const light = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), new THREE.MeshStandardMaterial({ color: 0x2ecc71, emissive: 0x2ecc71, emissiveIntensity: 0.8 }));
  light.position.set(0.1, 2.3, 0.33);
  outletPost.add(post, outlet, light);
  outletPost.position.set(10.2, 0, 1.2);
  scene.add(outletPost);
  const cord = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(10.2, 2, 1.45), new THREE.Vector3(9.6, 0.04, 1.4), new THREE.Vector3(6, 0.04, 1.3), new THREE.Vector3(4.8, 0.1, 1.2)]), 30, 0.03, 6),
    new THREE.MeshStandardMaterial({ color: 0x222222 })
  );
  outletPost.userData.cord = cord;
  scene.add(cord);
}

lab.tag(waterer, "waterer");
lab.tag(base, "base");
lab.tag(outletPost, "outlet");
lab.tag(spare, "spare");

const state = { hens: [], ice: 0, temp: 40 };
function buildHens() {
  state.hens.forEach((h) => scene.remove(h));
  state.hens = [];
  for (let i = 0; i < 6; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    scene.add(h);
    state.hens.push(h);
  }
}
function henToRun(h) {
  h.position.set(rand(runBounds.x0, runBounds.x1), 0, rand(runBounds.z0, runBounds.z1));
  wanderIn(h, runBounds);
}
function henToRoost(h, i) {
  const r = coop.roosts[0];
  h.position.set(CX + r.x0 + 0.4 + i * 0.8, r.y, r.z - 0.1);
  h.rotation.set(0, 0, 0);
  h.userData.mode = "roost";
}
lab.onFrame((dt, t) => {
  state.hens.forEach((h) => updateHen(h, dt, t, runBounds));
  base.userData.glow.material.emissiveIntensity = base.visible && lab.values.waterer === "heated" && state.temp < 36 ? 0.6 + Math.sin(t * 2) * 0.2 : 0;
});

/* ----- ice ----- */
const iceColor = new THREE.Color(0xe6f2f7);
const waterColor = new THREE.Color(0x6fa8c7);
function setIce(w, k) {
  const u = w.userData;
  u.ice.material.opacity = clamp(k * 1.4, 0, 0.95);
  u.ice.scale.y = 0.4 + k * 1.6;
  u.level.material.color.copy(waterColor).lerp(iceColor, clamp(k, 0, 1));
  u.level.material.opacity = 0.7 + k * 0.25;
}
function iceWord(k) {
  if (k < 0.12) return "None";
  if (k < 0.3) return "A thin skin";
  if (k < 0.6) return "Thin, breakable";
  return "Frozen solid";
}
const tempAt = (hour, low) => {
  // warmest at 18:00 (low + 12), coldest just before sunrise
  const h = hour < 18 ? hour + 24 : hour;
  const k = clamp((h - 18) / 12.5, 0, 1);
  return low + 12 * (1 - Math.sin(k * Math.PI * 0.5));
};

function show(morning = false) {
  const kind = lab.values.waterer;
  const ok = state.ice < 0.6;
  lab.readout([
    { label: "Outside now", value: `${Math.round(state.temp)}°F`, tone: state.temp < 32 ? "bad" : "" },
    { label: "Ice in the waterer", value: iceWord(state.ice), tone: state.ice >= 0.6 ? "bad" : state.ice < 0.12 ? "good" : "" },
    { label: "Water to drink", value: morning ? (ok ? "Yes" : "None") : "Not yet", tone: morning ? (ok ? "good" : "bad") : "" },
    { label: "Your morning chore", value: kind === "swap" ? "Swap waterers" : kind === "heated" ? "Check the cord" : ok ? "Top it up" : "Thaw it" },
  ]);
}

function setupWaterer() {
  const kind = lab.values.waterer;
  base.visible = kind === "heated";
  outletPost.visible = kind === "heated";
  outletPost.userData.cord.visible = kind === "heated";
  waterer.position.copy(SPOT);
  waterer.position.y = kind === "heated" ? 0.22 : 0;
  waterer.visible = true;
  spare.visible = false;
  setWatererLevel(waterer, 0.85);
  setIce(waterer, 0);
  setIce(spare, 0);
  setWatererLevel(spare, 0.95);
  state.ice = 0;
}

async function playNight() {
  lab.clearLog();
  setupWaterer();
  const low = lab.values.low;
  const kind = lab.values.waterer;
  state.hens.forEach((h, i) => henToRoost(h, i));
  lab.setHour(18);
  state.temp = tempAt(18, low);
  lab.log(`Dusk. Tonight's low is ${low}°F. ${kind === "heated" ? "The waterer sits on a heated base." : kind === "swap" ? "A second waterer waits indoors where it's warm." : "A plain plastic waterer, no heat."}`);
  let degreeHours = 0;
  let noted = false;
  await lab.tween(9, (k, lin) => {
    const hour = 18 + lin * 13;
    const prev = state.temp;
    lab.setHour(hour % 24);
    state.temp = tempAt(hour % 24, low);
    if (kind !== "heated") degreeHours += Math.max(0, 32 - (prev + state.temp) / 2) * 13 * Math.max(0, lin - (state._last ?? 0));
    state._last = lin;
    // about 80 degree-hours below freezing freezes a waterer this size solid
    state.ice = kind === "heated" ? 0 : clamp(degreeHours / 80, 0, 1);
    setIce(waterer, state.ice);
    if (!noted && state.ice > 0.12) {
      noted = true;
      lab.log("Ice is starting at the edge of the drinking tray, where the water is shallowest.", "bad");
    }
    show();
  });
  state._last = 0;
  lab.setHour(7);
  coop.setDoor(true);
  state.hens.forEach(henToRun);
  lab.flyTo({ target: [SPOT.x, 0.8, SPOT.z], radius: 7, theta: 0.05, phi: 1.1 });
  if (kind === "swap" && state.ice >= 0.3) {
    lab.log("07:00. You carry out the thawed waterer and take the frozen one inside.");
    spare.visible = true;
    spare.position.set(12, 0, 6);
    await lab.moveTo(spare, [SPOT.clone().add(new THREE.Vector3(0.2, 0, 1.6))], 5, false);
    await lab.moveTo(waterer, [new THREE.Vector3(12, 0, 6)], 5, false);
    waterer.visible = false;
    await lab.moveTo(spare, [SPOT], 3, false);
    state.ice = 0;
  }
  // the flock comes to drink
  const drinkFrom = spare.visible ? spare : waterer;
  const ok = state.ice < 0.6;
  await Promise.all(
    state.hens.slice(0, 3).map(async (h, i) => {
      h.userData.mode = "walk";
      const a = (i / 3) * Math.PI * 2;
      await lab.moveTo(h, [drinkFrom.position.clone().add(new THREE.Vector3(Math.cos(a) * 1.05, 0, Math.sin(a) * 1.05))], 2.4);
      h.lookAt(drinkFrom.position.x, h.position.y, drinkFrom.position.z);
      h.userData.mode = "idle";
      for (let j = 0; j < 3; j++) {
        h.userData.head.rotation.x = 1;
        await lab.wait(0.3);
        h.userData.head.rotation.x = 0;
        await lab.wait(0.25);
      }
      wanderIn(h, runBounds);
    })
  );
  show(true);
  if (!ok) {
    lab.log("The hens pecked at solid ice. No water this morning.", "bad");
    lab.toast("Frozen solid. A day without water and laying drops fast. Thaw it now, and plan on a heated base or a second waterer to swap.", "bad", 6);
    lab.complete("freeze");
  } else if (kind === "plain") {
    lab.log(state.ice >= 0.3 ? "The ice was thin enough that the hens broke through it." : "Barely any ice. A plain waterer handled this one.", "good");
    lab.toast(low >= 25 ? `At ${low}°F a plain waterer makes it to morning. Much colder and it won't.` : "Lucky night.", "good", 5);
    if (low >= 25) lab.complete("thin");
  } else if (kind === "heated") {
    lab.log("Open water all night. The base only heats when it's near freezing.", "good");
    lab.toast("Open water all morning. Plug it into a GFCI outdoor outlet and check the cord each day.", "good", 5);
    if (low <= 10) lab.complete("heat");
  } else {
    lab.log("Fresh water from the warm waterer. The frozen one thaws indoors for tomorrow.", "good");
    lab.toast("No power needed. Two waterers, swapped every morning.", "good", 5);
    if (low <= 10) lab.complete("swap");
  }
  lab.setHour(8);
}

function reset() {
  lab.clearLog();
  setupWaterer();
  lab.setHour(18);
  state.temp = tempAt(18, lab.values.low);
  state.hens.forEach(henToRun);
  show();
  lab.resetView();
}

buildHens();
state.hens.forEach(henToRun);

lab.start({
  steps: [
    { id: "freeze", title: "Frozen solid", text: "Leave a plain waterer out on a night of 15°F or colder." },
    { id: "thin", title: "Just below freezing", text: "Find a night a plain waterer can get through." },
    { id: "heat", title: "A heated base", text: "Keep the water open on a night of 10°F or colder with a heated base." },
    { id: "swap", title: "No power? Swap", text: "Get through a night of 10°F or colder with two waterers and no heat." },
  ],
  parts: [
    { key: "waterer", name: "Waterer", text: "Plastic holds up better than metal on a heated base. The shallow tray freezes first." },
    { key: "base", name: "Heated base", text: "A low-watt plate that keeps water just above freezing. Far safer than a heat lamp, which can start a coop fire." },
    { key: "outlet", name: "GFCI outlet", text: "Plug heated bases into a GFCI-protected outdoor outlet, and use a cord rated for outdoor use." },
    { key: "spare", name: "Spare waterer", text: "With no power, keep a second waterer inside and swap them every morning." },
  ],
  controls: [
    {
      type: "choice", key: "waterer", name: "Waterer", value: "plain",
      options: [{ value: "plain", label: "Plain" }, { value: "heated", label: "Heated base" }, { value: "swap", label: "Two to swap" }],
    },
    { type: "slider", key: "low", name: "Tonight's low", min: -10, max: 30, step: 5, value: 15, format: (v) => `${v}°F` },
  ],
  actions: [{ id: "playBtn", label: "Play a cold night", run: playNight }],
  onControl() {
    setupWaterer();
    state.temp = tempAt(18, lab.values.low);
    show();
  },
  reset,
});
setupWaterer();
state.temp = tempAt(18, 15);
show();
