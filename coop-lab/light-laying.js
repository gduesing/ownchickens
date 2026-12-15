// Coop Lab lesson: "Light and laying".
// Day length drives laying. Pick a month, play a week or a year, and try a timer light.

import { createLab, THREE, rand, clamp, clockText } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeEgg, makeBulb, setBulb } from "./models.js";

let dateText = "June 21";
const lab = createLab({
  env: "yard",
  hour: 12,
  clockFormat: (h) => `${dateText} · ${clockText(h)}`,
  view: { target: [0.5, 2.6, 0], radius: 22, theta: 0.4, phi: 1.12, minRadius: 4 },
});
const { scene } = lab;

const CX = -4;
const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: CX, z: 0, roosts: [{ y: 2.1, z: 0.6 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
coop.setCutaway(true);
const run = makeRun({ x0: -1, x1: 9, z0: -4, z1: 4, h: 6, gapLeft: [-0.8, 0.8] });
scene.add(run.group);
const runBounds = run.bounds;
const bulb = makeBulb();
bulb.position.set(CX, 5.5, -0.4);
scene.add(bulb);
const timer = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.4, 0.15), new THREE.MeshStandardMaterial({ color: 0xeeeeee }));
timer.position.set(CX - 2.8, 4.4, -1.6);
scene.add(timer);

lab.tag(bulb, "bulb");
lab.tag(timer, "timer");
lab.tag(coop.parts.nests, "nests");
lab.tag(coop.parts.window, "window");

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOY = [21, 52, 80, 111, 141, 172, 202, 233, 264, 294, 325, 355];
const dayLength = (doy) => 12 + 2.9 * Math.sin((2 * Math.PI * (doy - 80)) / 365); // about 40°N
const LIGHT_HOURS = 14;
const lightOn = (L) => 12.5 + L / 2 - LIGHT_HOURS; // timer turns on this early in the morning

function eggsPerHenWeek(month, withLight) {
  const L = dayLength(DOY[month]);
  const eff = withLight ? Math.max(L, LIGHT_HOURS) : L;
  let rate = 5.5 * clamp((eff - 10) / 4, 0.08, 1);
  // added light helps a lot, but winter laying rarely matches summer
  if (withLight && L < LIGHT_HOURS) rate *= 0.85;
  // most hens molt in the fall, light or not
  if (month === 9 || month === 10) rate *= 0.35;
  return rate;
}

const state = { hens: [], eggs: [], week: 0, total: 0 };
function buildHens() {
  for (let i = 0; i < 6; i++) {
    const h = makeHen(HEN_COLORS[i % HEN_COLORS.length]);
    scene.add(h);
    state.hens.push(h);
    toRun(h);
  }
}
function toRun(h) {
  h.position.set(rand(runBounds.x0, runBounds.x1), 0, rand(runBounds.z0, runBounds.z1));
  h.userData.mode = "idle";
  wanderIn(h, runBounds);
}
function toRoost(h, i) {
  const r = coop.roosts[0];
  h.position.set(CX + r.x0 + 0.4 + i * 0.8, r.y, r.z - 0.1);
  h.rotation.set(0, 0, 0);
  h.userData.mode = "roost";
}
lab.onFrame((dt, t) => state.hens.forEach((h) => updateHen(h, dt, t, runBounds)));

function clearEggs() {
  state.eggs.forEach((e) => e.parent && e.parent.remove(e));
  state.eggs = [];
}
function layEgg() {
  const slots = coop.nestSlots;
  const s = slots[state.eggs.length % slots.length];
  const n = Math.floor(state.eggs.length / slots.length);
  const e = makeEgg([0xd9a777, 0xf2ece0, 0xc98a55][state.eggs.length % 3]);
  e.position.set(s.x - 0.3 + (n % 4) * 0.18, s.y + 0.04 + Math.floor(n / 4) * 0.12, s.z + (n % 2) * 0.12);
  e.rotation.z = Math.PI / 2;
  s.group.add(e);
  state.eggs.push(e);
}

function setDate(month) {
  const L = dayLength(DOY[month]);
  lab.sunrise = 12.5 - L / 2;
  lab.sunset = 12.5 + L / 2;
  dateText = `${MONTHS[month].slice(0, 3)} ${DOY[month] - [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][month]}`;
  return L;
}
const hm = (h) => {
  const m = Math.round(h * 60);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
};
function show(extra = []) {
  const m = lab.values.month;
  const L = dayLength(DOY[m]);
  const light = lab.values.light;
  lab.readout([
    { label: "Daylight", value: hm(L), tone: L >= 14 ? "good" : L < 11 ? "bad" : "" },
    { label: "With the timer light", value: light ? hm(Math.max(L, LIGHT_HOURS)) : "Off" },
    { label: "Eggs a week, 6 hens", value: `About ${Math.round(eggsPerHenWeek(m, light) * 6)}` },
    ...extra,
  ]);
}

async function playWeek() {
  lab.resetView();
  lab.clearLog();
  clearEggs();
  const m = lab.values.month;
  const light = lab.values.light;
  const L = setDate(m);
  const perWeek = eggsPerHenWeek(m, light) * 6;
  const days = [];
  let carry = 0;
  for (let d = 0; d < 7; d++) {
    const x = perWeek / 7 + carry;
    const n = Math.floor(x + 1e-6);
    carry = x - n;
    days.push(n);
  }
  lab.log(`A week in ${MONTHS[m]}: ${hm(L)} of daylight${light && L < LIGHT_HOURS ? `, and the timer light comes on at ${clockText(lightOn(L))} to make ${hm(LIGHT_HOURS)}` : ""}.`);
  let total = 0;
  for (let d = 0; d < 7; d++) {
    // night
    lab.setHour(22);
    state.hens.forEach(toRoost);
    setBulb(bulb, false);
    await lab.wait(0.35);
    if (light && L < LIGHT_HOURS) {
      lab.setHour(lightOn(L));
      setBulb(bulb, true);
      await lab.wait(0.45);
    }
    lab.setHour(Math.max(lab.sunrise + 0.3, 7));
    setBulb(bulb, false);
    state.hens.forEach(toRun);
    // eggs come in the morning
    for (let k = 0; k < days[d]; k++) {
      layEgg();
      await lab.wait(0.12);
    }
    total += days[d];
    lab.hudRight(`Day ${d + 1}: ${total} eggs`);
    show([{ label: "This week so far", value: String(total) }]);
    await lab.tween(0.9, (k) => lab.setHour(Math.max(lab.sunrise + 0.3, 7) + k * (lab.sunset - Math.max(lab.sunrise + 0.3, 7))));
  }
  lab.log(`${total} eggs this week from 6 hens.`, total >= 20 ? "good" : total < 8 ? "bad" : "");
  if (m >= 9 && m <= 10) lab.log("Fall molt. Most hens slow down or stop now no matter how much light they get.");
  if (!light && L < 11) {
    lab.toast("Short days, few eggs. That's normal. Hens need about 14 hours of light to lay well.", "", 5);
    lab.complete("short");
  }
  if (L >= 14) {
    lab.toast("Long summer days. Laying at its peak.", "good", 4);
    lab.complete("long");
  }
  if (light && L < 11) {
    lab.toast("Extra morning light brought laying back up. It's your choice: many keepers let hens rest in winter.", "good", 6);
    lab.complete("light");
  }
  lab.setHour(12);
  lab.hudRight("");
  show([{ label: "Last week", value: `${total} eggs` }]);
}

async function playYear() {
  lab.resetView();
  lab.clearLog();
  clearEggs();
  const light = lab.values.light;
  let total = 0;
  lab.log(light ? "A year with a timer light in fall and winter." : "A year with natural light only.");
  for (let m = 0; m < 12; m++) {
    lab.set("month", m, false);
    setDate(m);
    const wk = Math.round(eggsPerHenWeek(m, light) * 6);
    const month = Math.round(wk * 4.35);
    total += month;
    clearEggs();
    for (let k = 0; k < Math.min(24, wk); k++) layEgg();
    await lab.tween(0.9, (k) => lab.setHour(lab.sunrise + 0.4 + k * (lab.sunset - lab.sunrise - 0.8)));
    lab.log(`${MONTHS[m].slice(0, 3)}: ${"■".repeat(Math.max(1, Math.round(wk / 3)))} about ${wk} a week`, wk >= 25 ? "good" : wk < 10 ? "bad" : "");
    show([{ label: "Eggs so far this year", value: String(total) }]);
  }
  lab.log(`About ${total} eggs in a year from 6 hens.`, "good");
  lab.complete("year");
  lab.setHour(12);
}

function reset() {
  lab.clearLog();
  clearEggs();
  setBulb(bulb, false);
  setDate(lab.values.month);
  lab.setHour(12);
  lab.hudRight("");
  state.hens.forEach(toRun);
  show();
  lab.resetView();
}

buildHens();

lab.start({
  steps: [
    { id: "short", title: "Short days", text: "Play a week in December with no extra light." },
    { id: "long", title: "Long days", text: "Play a week in June." },
    { id: "light", title: "A timer light", text: "Play a winter week with the timer light on." },
    { id: "year", title: "A whole year", text: "Play a year and watch laying rise and fall." },
  ],
  parts: [
    { key: "bulb", name: "Coop light", text: "A low-watt LED is enough. Never a heat lamp, which can start a fire." },
    { key: "timer", name: "Timer", text: "Add light in the early morning, not the evening, so hens are already on the roost when it gets dark naturally." },
    { key: "nests", name: "Nest boxes", text: "Most eggs are laid in the morning, a few hours after the lights come up." },
    { key: "window", name: "Window", text: "Natural daylight counts. A coop with good windows gets more of it." },
  ],
  controls: [
    { type: "slider", key: "month", name: "Month", min: 0, max: 11, step: 1, value: 5, format: (v) => MONTHS[v] },
    { type: "toggle", key: "light", name: "Timer light", on: "Adds morning light up to 14 hours", off: "Natural light only", value: false },
  ],
  actions: [
    { id: "weekBtn", label: "Play a week", run: playWeek },
    { id: "yearBtn", label: "Play a year", run: playYear },
  ],
  onControl() {
    clearEggs();
    setDate(lab.values.month);
    lab.setHour(12);
    show();
  },
  reset,
});
setDate(5);
lab.setHour(12);
show();
