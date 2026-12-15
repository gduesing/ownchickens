// Coop Lab lesson: "Chicks in the brooder".
// Chicks show you whether the heat is right by where they stand.

import { createLab, THREE, rand, clamp, box, cyl, ownMat } from "./engine.js";
import { makeChick, makeWaterer, setWatererLevel, makeFeeder, setFeederLevel } from "./models.js";

const lab = createLab({
  env: "studio",
  clock: false,
  view: { target: [0, 0.3, 0], radius: 6.2, theta: 0.25, phi: 0.82, minRadius: 1.5, maxRadius: 20 },
});
const { scene } = lab;

const ROOM = 70;
const SIZES = {
  roomy: { name: "Roomy", w: 4.2, d: 2.6, L: 0.85 },
  cramped: { name: "Cramped", w: 2, d: 1.5, L: 1.5 }, // a small box traps the heat
};
const target = (week) => Math.max(ROOM, 95 - 5 * (week - 1));

/* ----- the brooder box, rebuilt when its size changes ----- */
const parts = {};
let B = null;
const brooder = new THREE.Group();
scene.add(brooder);
function buildBrooder() {
  brooder.clear();
  const s = SIZES[lab.values?.size ?? "roomy"];
  const hw = s.w / 2;
  const hd = s.d / 2;
  const wallH = 1.3;
  const wallMat = 0xd7c49a;
  const g = new THREE.Group();
  g.add(box(s.w + 0.1, 0.05, s.d + 0.1, 0xb89d6a, 0, 0.025, 0));
  const bedding = box(s.w, 0.06, s.d, 0xe8d79a, 0, 0.08, 0);
  g.add(bedding);
  const walls = new THREE.Group();
  walls.add(box(s.w + 0.1, wallH, 0.05, wallMat, 0, wallH / 2, -hd - 0.025));
  walls.add(box(0.05, wallH, s.d + 0.1, wallMat, -hw - 0.025, wallH / 2, 0));
  walls.add(box(0.05, wallH, s.d + 0.1, wallMat, hw + 0.025, wallH / 2, 0));
  const front = box(s.w + 0.1, 0.35, 0.05, wallMat, 0, 0.175, hd + 0.025);
  walls.add(front);
  g.add(walls);
  // heat plate at the left end
  const plateX = -hw + 0.6;
  const plate = new THREE.Group();
  const top = box(0.9, 0.06, 0.9, 0x3c3f44, 0, 0.42, 0);
  plate.add(top);
  const glowMat = ownMat(0x7a2b1a, { emissive: 0xff5a2a, emissiveIntensity: 0.4 });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.02, 0.82), glowMat);
  glow.position.y = 0.38;
  plate.add(glow);
  [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]].forEach(([x, z]) => plate.add(cyl(0.025, 0.025, 0.4, 0x8a8f96, x, 0.2, z, 6)));
  plate.position.set(plateX, 0.1, 0);
  g.add(plate);
  // a thermometer at chick height, at the edge of the heat
  const thermo = new THREE.Group();
  thermo.add(box(0.06, 0.3, 0.02, 0xf2f2f2, 0, 0.25, 0));
  const bulbMat = ownMat(0xd23b2b);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1, 0.025), bulbMat);
  bar.position.set(0, 0.14, 0.01);
  thermo.add(bar);
  thermo.position.set(plateX + 0.5, 0.1, -hd + 0.08);
  g.add(thermo);
  // food and water at the cool end
  const waterer = makeWaterer();
  waterer.scale.setScalar(0.38);
  waterer.position.set(hw - 0.45, 0.11, hd > 1 ? -0.55 : -0.35);
  setWatererLevel(waterer, 0.8);
  g.add(waterer);
  const feeder = makeFeeder();
  feeder.scale.setScalar(0.35);
  feeder.position.set(hw - 0.45, 0.11, hd > 1 ? 0.55 : 0.4);
  setFeederLevel(feeder, 0.8);
  g.add(feeder);
  brooder.add(g);
  Object.assign(parts, { plate, glowMat, thermo, bar, waterer, feeder, bedding, walls });
  B = { s, hw, hd, plateX, food: [new THREE.Vector3(hw - 0.45, 0.11, waterer.position.z + 0.35), new THREE.Vector3(hw - 0.45, 0.11, feeder.position.z - 0.32)] };
  lab.tag(plate, "plate");
  lab.tag(thermo, "thermo");
  lab.tag(waterer, "water");
  lab.tag(feeder, "feeder");
  lab.tag(bedding, "bedding");
  lab.tag(walls, "walls");
}

/* ----- the temperature at a spot ----- */
function tempAt(d, heat) {
  if (heat <= ROOM) return ROOM;
  return ROOM + (heat - ROOM) * Math.exp(-Math.max(0, d - 0.42) / B.s.L);
}
function maxDist() {
  const corners = [[B.hw, B.hd], [B.hw, -B.hd]];
  return Math.max(...corners.map(([x, z]) => Math.hypot(x - 0.12 - B.plateX, Math.abs(z) - 0.12)));
}
function spotAt(d) {
  // a point about d from the plate's center, inside the walls
  for (let tries = 0; tries < 40; tries++) {
    const a = rand(-Math.PI * 0.75, Math.PI * 0.75);
    const x = B.plateX + Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (Math.abs(x) < B.hw - 0.12 && Math.abs(z) < B.hd - 0.12) return new THREE.Vector3(x, 0.11, z);
  }
  // pinned to the far end
  return new THREE.Vector3(B.hw - 0.14, 0.11, rand(-B.hd + 0.15, B.hd - 0.15));
}

/* ----- chicks ----- */
const COLORS = [0xf2d36b, 0xf4dd85, 0x8a6a45, 0xe9c35a, 0x2f2a26, 0xf2d36b, 0xc9a26a, 0xf4dd85, 0xe9c35a, 0x6b5240];
const chicks = [];
function buildChicks() {
  chicks.forEach((c) => c.parent && c.parent.remove(c));
  chicks.length = 0;
  const week = lab.values?.week ?? 1;
  const grow = 1 + (week - 1) * 0.28;
  COLORS.forEach((col) => {
    const c = makeChick(col);
    c.scale.setScalar(grow);
    c.position.copy(spotAt(rand(0.5, 1.4)));
    c.rotation.y = rand(0, Math.PI * 2);
    c.userData.mood = "ok";
    scene.add(c);
    chicks.push(c);
  });
}
lab.onFrame((dt, t) => {
  chicks.forEach((c) => {
    const u = c.userData;
    const ph = u.phase + t;
    if (u.mood === "cold") {
      u.body.position.x = Math.sin(ph * 40) * 0.008;
      u.body.scale.set(1.1, 0.95, 1.1);
      u.head.position.y = 0.25;
    } else if (u.mood === "hot") {
      u.body.position.x = 0;
      u.body.scale.set(1.18, 0.9, 1);
      u.head.position.y = 0.3;
      u.head.rotation.x = -0.35 + Math.sin(ph * 12) * 0.15;
    } else {
      u.body.position.x = 0;
      u.body.scale.set(1, 1, 1);
      u.head.position.y = 0.29;
      u.head.rotation.x = u.moving ? 0 : Math.max(0, Math.sin(ph * 1.7)) * 0.6;
    }
  });
});

/* ----- what the chicks are telling you ----- */
function verdict() {
  const heat = lab.values.heat;
  const t = target(lab.values.week);
  const far = tempAt(maxDist(), heat);
  if (heat < t - 2) return "cold";
  if (far > t + 3) return "hot";
  if (heat > t + 12) return "warm";
  return "right";
}
function show(extra = []) {
  const heat = lab.values.heat;
  const week = lab.values.week;
  const t = target(week);
  const far = Math.round(tempAt(maxDist(), heat));
  lab.hudLeft(`Week ${week}`);
  parts.glowMat.emissiveIntensity = heat <= ROOM ? 0 : 0.3 + ((heat - ROOM) / 35) * 1.6;
  parts.bar.scale.y = clamp((tempAt(0.6, heat) - 40) / 80, 0.05, 1) * 0.28;
  parts.bar.position.y = 0.1 + parts.bar.scale.y / 2;
  lab.readout([
    { label: "Under the heat", value: heat <= ROOM ? "Off" : `${heat}°F` },
    { label: "Coolest corner", value: `${far}°F` },
    { label: `Right for week ${week}`, value: t <= ROOM ? "No heat needed in a warm room" : `About ${t}°F under the heat` },
    ...extra,
  ]);
}

const SAY = {
  cold: ["Too cold. They're piled up under the heat, peeping loudly.", "bad"],
  hot: ["Too hot. They're pressed against the far wall with beaks open and nowhere cooler to go.", "bad"],
  warm: ["A bit warm. They're avoiding the heat and staying near the far end.", ""],
  right: ["Just right. Some rest at the edge of the heat, others eat and drink, and they're quietly peeping.", "good"],
};

async function playHour() {
  lab.resetView();
  lab.clearLog();
  const heat = lab.values.heat;
  const t = target(lab.values.week);
  const v = verdict();
  const md = maxDist();
  const moves = chicks.map((c, i) => {
    const want = t + rand(-3, 3);
    let d;
    let mood = "ok";
    if (heat <= want) {
      d = rand(0, 0.28);
      mood = heat < t - 2 ? "cold" : "ok";
    } else {
      d = 0.42 + B.s.L * Math.log((heat - ROOM) / Math.max(1, want - ROOM));
      if (d > md - 0.1) {
        d = md;
        mood = "hot";
      }
    }
    // when it's comfortable, a few wander off to eat and drink
    let p = spotAt(d);
    if (v === "right" && i % 3 === 0) p = B.food[i % 2].clone().add(new THREE.Vector3(rand(-0.15, 0.15), 0, rand(-0.12, 0.12)));
    if (mood === "hot") p = new THREE.Vector3(B.hw - 0.14 - rand(0, 0.12), 0.11, rand(-B.hd + 0.14, B.hd - 0.14));
    c.userData.mood = "ok";
    c.userData.moving = true;
    return lab.wait(rand(0, 0.6)).then(() => lab.moveTo(c, [p], 0.9 * c.scale.x)).then(() => {
      c.userData.moving = false;
      c.userData.mood = mood;
      if (mood === "cold") c.rotation.y = Math.atan2(B.plateX - c.position.x, -c.position.z);
    });
  });
  lab.hudRight("Watching…");
  await Promise.all(moves);
  await lab.wait(1.2);
  lab.hudRight("");
  const [text, tone] = SAY[v];
  lab.log(text, tone);
  show([{ label: "The chicks say", value: { cold: "Too cold", hot: "Too hot", warm: "A bit warm", right: "Just right" }[v], tone: v === "right" ? "good" : v === "warm" ? "" : "bad" }]);
  if (v === "cold") lab.complete("cold");
  if (v === "hot") {
    lab.toast(lab.values.size === "cramped" ? "In a small brooder there's no cool side to escape to. Give chicks room to move away from the heat." : "Even the far end is too warm. Turn the heat down.", "bad", 6);
    lab.complete("hot");
  }
  if (v === "right") {
    lab.complete("right");
    if (lab.values.week >= 3) lab.complete("older");
  }
  if (v === "warm") {
    lab.toast("They got away from the extra heat because the brooder has a cool side. Still, turn it down.", "", 5);
    lab.complete("warm");
  }
}

function reset() {
  lab.clearLog();
  lab.hudRight("");
  buildBrooder();
  buildChicks();
  show();
  lab.resetView();
}

lab.start({
  steps: [
    { id: "cold", title: "Too cold", text: "Set week 1 and turn the heat down below 90°F, then play an hour." },
    { id: "right", title: "Just right", text: "Find the heat where they spread out and settle." },
    { id: "older", title: "A few weeks on", text: "Pick week 3 or later and find the right heat again. It's lower each week." },
    { id: "warm", title: "Room to escape", text: "Turn the heat all the way up for week 4 and watch them move away from it." },
    { id: "hot", title: "Nowhere to go", text: "Now pick the cramped brooder with the same heat." },
  ],
  parts: [
    { key: "plate", name: "Heat plate", text: "A radiant heat plate warms chicks from above, like a hen. It's much safer than a heat lamp, which can start a fire. Raise it as they grow." },
    { key: "thermo", name: "Thermometer", text: "Measure at chick height, right at the edge of the heat. Then let the chicks tell you if it's right." },
    { key: "water", name: "Chick waterer", text: "Shallow, so chicks can't drown. Keep it away from the heat and raise it a little as they grow so it stays clean." },
    { key: "feeder", name: "Chick feeder", text: "Chick starter feed only for the first weeks. Keep it at the cool end so they leave the heat to eat." },
    { key: "bedding", name: "Bedding", text: "Pine shavings. For the first few days, paper towels over the shavings stop chicks from eating bedding. Avoid slick newspaper, which can hurt their legs." },
    { key: "walls", name: "Walls", text: "Tall enough to keep drafts off and stop jumpers. A lid with mesh keeps out pets and older chicks who learn to fly." },
  ],
  controls: [
    { type: "choice", key: "week", name: "Chicks' age", value: 1, options: [1, 2, 3, 4, 5, 6].map((w) => ({ value: w, label: `Week ${w}` })) },
    { type: "slider", key: "heat", name: "Heat under the plate", min: 70, max: 105, step: 5, value: 95, format: (v) => (v <= ROOM ? "Off" : `${v}°F`) },
    { type: "choice", key: "size", name: "Brooder", value: "roomy", options: Object.entries(SIZES).map(([value, s]) => ({ value, label: s.name })) },
  ],
  actions: [{ id: "playBtn", label: "Play an hour", run: playHour }],
  onControl(key) {
    if (key === "size") {
      buildBrooder();
      buildChicks();
    }
    if (key === "week") buildChicks();
    chicks.forEach((c) => (c.userData.mood = "ok"));
    show();
  },
  reset,
});
buildBrooder();
buildChicks();
show();
