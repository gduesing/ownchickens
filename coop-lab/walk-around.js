// Coop Lab lesson: "Walk around a coop".
// Find the part that does each job.

import { createLab, THREE, makeLabel, rand } from "./engine.js";
import { makeHen, HEN_COLORS, updateHen, wanderIn, makeCoop, makeRun, makeFeeder, makeWaterer, makeEgg } from "./models.js";

const lab = createLab({
  env: "yard",
  clock: false,
  view: { target: [1.5, 2.4, 0], radius: 26, theta: 0.55, phi: 1.1, minRadius: 5 },
});
const { scene } = lab;

const coop = makeCoop({ w: 6, d: 4, h: 4, floorY: 2, x: -3, z: 0, roosts: [{ y: 2.1, z: 0.7 }], nests: { count: 2, y: 0.5 } });
scene.add(coop.group);
const run = makeRun({ x0: 0, x1: 12, z0: -4, z1: 4, h: 6, gapLeft: [-2, 2] });
scene.add(run.group);

const feeder = makeFeeder();
feeder.position.set(7.5, 0, -2.2);
scene.add(feeder);
const waterer = makeWaterer();
waterer.position.set(9.5, 0, 2);
scene.add(waterer);

// an egg in the first nest box
coop.group.updateMatrixWorld(true);
const slot = coop.nestSlots[0];
const egg = makeEgg(0xd9a777);
egg.position.set(slot.x, slot.y + 0.05, slot.z);
egg.rotation.z = Math.PI / 2;
coop.group.add(egg);

const P = coop.parts;
lab.tag(P.roost, "roost");
lab.tag(P.nests, "nests");
lab.tag(P.popdoor, "popdoor");
lab.tag(P.ramp, "ramp");
lab.tag(P.vents, "vents");
lab.tag(P.window, "window");
lab.tag(P.bedding, "bedding");
lab.tag(P.legs, "legs");
lab.tag(P.roof, "roof");
lab.tag(P.cleanout, "cleanout");
lab.tag(run.panels, "run");
lab.tag(feeder, "feeder");
lab.tag(waterer, "waterer");

const PARTS = [
  { key: "roost", name: "Roost bar", text: "Hens sleep perched up high, gripping a bar. A flat 2x4 with the wide side up lets them cover their toes in winter. Give each hen 8 to 10 inches." },
  { key: "nests", name: "Nest boxes", text: "Dark, quiet boxes for laying, set lower than the roost so nobody sleeps in them. One box for every 3 to 4 hens is plenty." },
  { key: "popdoor", name: "Pop door", text: "The small door hens use to go in and out. Close it every night, or check that an automatic door really closes." },
  { key: "ramp", name: "Ramp", text: "Cleats on the ramp give hens grip on the way up and down." },
  { key: "vents", name: "Vents", text: "Openings high under the roof let warm, damp air out without a draft on the birds. Cover them with hardware cloth and leave them open all year." },
  { key: "window", name: "Window", text: "Lets in light and summer air. Hardware cloth, not chicken wire, keeps raccoon hands out." },
  { key: "bedding", name: "Bedding", text: "Pine shavings or straw on the floor soak up droppings. Replace or top it up before it gets damp or smells of ammonia." },
  { key: "legs", name: "Raised floor", text: "Legs keep the floor dry, give hens shade underneath and leave no hidden space for rats to nest." },
  { key: "roof", name: "Roof", text: "Keeps rain and snow off. An overhang stops rain from blowing in the vents." },
  { key: "cleanout", name: "Cleanout door", text: "A big door at your height for scooping bedding and collecting eggs. Cleaning is easy only if you can reach every corner." },
  { key: "run", name: "Run", text: "A fenced yard covered with hardware cloth on the sides and top. Plan about 10 sq ft per hen." },
  { key: "feeder", name: "Feeder", text: "Hang it at about back height so hens don't scratch feed out onto the ground." },
  { key: "waterer", name: "Waterer", text: "Clean water every day. Keep it in the shade in summer and from freezing in winter." },
];

const QUESTIONS = [
  { id: "roost", title: "Where do they sleep?", ask: "Where do hens sleep at night?" },
  { id: "nests", title: "Where do eggs go?", ask: "Where do hens lay their eggs?" },
  { id: "vents", title: "Where does damp air go?", ask: "Where does warm, damp air leave the coop?" },
  { id: "popdoor", title: "Close it every night", ask: "What do you close every single night?" },
  { id: "legs", title: "No rats underneath", ask: "What keeps the floor dry and leaves no hiding spot for rats?" },
  { id: "cleanout", title: "Clean it out", ask: "How do you get in to scoop out old bedding?" },
  { id: "window", title: "Light, not hands", ask: "What lets light in but keeps raccoon hands out?" },
  { id: "bedding", title: "Soak it up", ask: "What soaks up droppings on the floor?" },
];
const STEPS = QUESTIONS.map((q) => ({ id: q.id, title: q.title, text: q.ask }));

const state = { asking: null, labels: [] };

// labels over each part
PARTS.forEach((p) => {
  const obj = lab.partObjects[p.key];
  const b = new THREE.Box3().setFromObject(obj);
  const c = b.getCenter(new THREE.Vector3());
  const s = makeLabel(p.name, { size: 0.45 });
  s.position.set(c.x, b.max.y + 0.45, c.z);
  s.visible = false;
  scene.add(s);
  state.labels.push(s);
});

const hens = HEN_COLORS.slice(0, 6).map((c, i) => {
  const h = makeHen(c);
  h.position.set(rand(4, 10), 0, rand(-2.5, 2.5));
  h.rotation.y = rand(0, 6);
  scene.add(h);
  wanderIn(h, run.bounds);
  if (i === 0) h.userData.speed = 1.1;
  return h;
});

lab.onFrame((dt, t) => hens.forEach((h) => updateHen(h, dt, t, run.bounds)));

function progress() {
  lab.hudLeft(`${lab.state.done.size} of ${QUESTIONS.length} found`);
}

function ask() {
  const left = QUESTIONS.filter((q) => !lab.isDone(q.id));
  if (!left.length) {
    lab.toast("You found every part. Try turning the coop around with the cutaway on.", "good");
    return;
  }
  const others = left.filter((q) => q !== state.asking);
  state.asking = (others.length ? others : left)[Math.floor(Math.random() * (others.length || left.length))];
  lab.toast(state.asking.ask, "", 6);
  lab.log(`Question: ${state.asking.ask}`);
  lab.clearSelection();
}

function show() {
  if (!state.asking) {
    lab.toast("Ask a question first.");
    return;
  }
  const q = state.asking;
  const part = PARTS.find((p) => p.key === q.id);
  lab.selectPart(q.id, true);
  lab.flash(q.id, 0xe8c06f, 2.5);
  lab.log(`Answer: the ${part.name.toLowerCase()}.`);
  state.asking = null;
  if (["roost", "nests", "bedding"].includes(q.id)) lab.setCutaway(true);
}

lab.onSelectPart = (key) => {
  const q = state.asking;
  if (!q) return;
  const part = PARTS.find((p) => p.key === key);
  if (key === q.id) {
    lab.toast(`Yes, the ${part.name.toLowerCase()}. ${part.text.split(". ")[0]}.`, "good", 5);
    lab.log(`Found it: the ${part.name.toLowerCase()}.`, "good");
    lab.flash(key, 0x6fbf6f, 1.6);
    state.asking = null;
    lab.complete(q.id);
    progress();
  } else {
    lab.toast(`That's the ${part.name.toLowerCase()}. Try another part.`, "bad", 3);
  }
};

lab.start({
  steps: STEPS,
  parts: PARTS,
  controls: [
    { type: "toggle", key: "labels", name: "Name tags", on: "Shown over every part", off: "Hidden", value: false, live: true },
    { type: "toggle", key: "door", name: "Pop door", on: "Open for the day", off: "Closed for the night", value: true, live: true },
  ],
  actions: [
    { id: "askBtn", label: "Ask me a question", run: async () => ask() },
    { id: "showBtn", label: "Show me", run: async () => show() },
  ],
  onControl(key, v) {
    if (key === "labels") state.labels.forEach((s) => (s.visible = v));
    if (key === "door") coop.setDoor(v);
  },
  cutaway: (on) => coop.setCutaway(on),
  reset() {
    state.asking = null;
    lab.clearSelection();
    lab.setCutaway(false);
    lab.resetView();
  },
});
progress();
