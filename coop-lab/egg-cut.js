// Coop Lab lesson: "Cut an egg in half".
// Slice a giant egg, see its layers, and watch what changes as it ages.

import { createLab, THREE, clamp, cyl, ownMat, tube } from "./engine.js";
import { eggGeometry } from "./models.js";

const lab = createLab({
  env: "studio",
  clock: false,
  view: { target: [0, 2.6, 0], radius: 10, theta: 0.9, phi: 1.15, minRadius: 3, maxRadius: 30 },
});
const { scene, renderer } = lab;
if (renderer) renderer.localClippingEnabled = true;

const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 3);
const clipped = (color, opts = {}) => {
  const m = ownMat(color, { side: THREE.DoubleSide, ...opts });
  m.clippingPlanes = [plane];
  return m;
};

// the egg lies on its side, blunt end toward +z
const egg = new THREE.Group();
egg.position.set(0, 2.6, 0);
scene.add(egg);
const along = (m) => {
  m.rotation.x = Math.PI / 2;
  return m;
};
const shell = along(new THREE.Mesh(eggGeometry(1.5, 2, 48), clipped(0xc98a55, { roughness: 0.6 })));
const shellInside = along(new THREE.Mesh(eggGeometry(1.45, 1.95, 48), clipped(0xf3ece0, { roughness: 0.8 })));
const membrane = along(new THREE.Mesh(eggGeometry(1.42, 1.92, 48), clipped(0xf8f6ee, { transparent: true, opacity: 0.55 })));
const thin = along(new THREE.Mesh(eggGeometry(1.38, 1.88, 40), clipped(0xf7f2d6, { transparent: true, opacity: 0.18, depthWrite: false })));
const thick = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), clipped(0xf2ecc4, { transparent: true, opacity: 0.4, depthWrite: false }));
thick.scale.set(1.05, 1.0, 1.35);
const yolk = new THREE.Mesh(new THREE.SphereGeometry(0.62, 40, 24), clipped(0xf0a81e, { roughness: 0.35 }));
yolk.position.set(0, 0.05, -0.1);
const disc = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), clipped(0xfff8e6));
disc.rotation.x = -Math.PI / 2;
disc.position.set(0, 0.62, 0);
yolk.add(disc);
const aircell = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), clipped(0xcfdbe0, { transparent: true, opacity: 0.85 }));
const chalazae = new THREE.Group();
[-1, 1].forEach((s) => {
  const pts = [];
  for (let i = 0; i <= 10; i++) pts.push(new THREE.Vector3(Math.sin(i * 1.4) * 0.05, 0.05 + Math.cos(i * 1.4) * 0.05, s * (0.55 + i * 0.07)));
  chalazae.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.05, 6), clipped(0xfffdf4)));
});
const bloom = along(new THREE.Mesh(eggGeometry(1.52, 2.02, 48), ownMat(0xffffff, { transparent: true, opacity: 0.12, roughness: 0.15 })));
bloom.material.clippingPlanes = [plane];
egg.add(shell, shellInside, membrane, thin, thick, yolk, aircell, chalazae, bloom);
[thin, thick].forEach((m) => (m.renderOrder = 3));

// a stand to rest it on
const stand = cyl(1.0, 1.3, 1.1, 0xb9b2a2, 0, 0.55, 0, 32);
scene.add(stand);

lab.tag(shell, "shell");
lab.tag(bloom, "bloom");
lab.tag(membrane, "membranes");
lab.tag(aircell, "aircell");
lab.tag(thick, "thick");
lab.tag(thin, "thin");
lab.tag(chalazae, "chalazae");
lab.tag(yolk, "yolk");

/* ----- age ----- */
const AGES = {
  fresh: { name: "Fresh", air: 0.18, thick: 1, yolkFlat: 1, chal: 1, float: "flat" },
  three: { name: "3 weeks", air: 0.38, thick: 0.75, yolkFlat: 0.9, chal: 0.8, float: "tilt" },
  six: { name: "6 weeks", air: 0.6, thick: 0.5, yolkFlat: 0.8, chal: 0.5, float: "stand" },
  old: { name: "3 months", air: 0.9, thick: 0.25, yolkFlat: 0.68, chal: 0.2, float: "float" },
};
const AGE_ORDER = ["fresh", "three", "six", "old"];
function effectiveAge() {
  // washing strips the bloom, so the egg loses moisture a little faster
  const i = AGE_ORDER.indexOf(lab.values.age);
  return lab.values.washed && i > 0 && i < 3 ? AGES[AGE_ORDER[i]] : AGES[lab.values.age];
}
function applyAge() {
  const a = effectiveAge();
  const washed = lab.values.washed;
  const air = clamp(a.air + (washed && lab.values.age !== "fresh" ? 0.08 : 0), 0, 1);
  // air cell sits at the blunt end and grows inward
  const d = 0.12 + air * 0.45;
  const zc = 1.92 - d;
  const t = zc / 1.92;
  const rad = 0.92 * 1.42 * Math.sqrt(1 - t * t) * (1 + 0.16 * t);
  aircell.scale.set(rad, rad, d);
  aircell.position.set(0, 0, zc);
  thick.scale.set(1.05 * (0.7 + 0.3 * a.thick), 1.0 * (0.6 + 0.4 * a.thick), 1.35 * (0.75 + 0.25 * a.thick));
  thick.material.opacity = 0.15 + 0.25 * a.thick;
  yolk.scale.set(1 / Math.sqrt(a.yolkFlat), a.yolkFlat, 1 / Math.sqrt(a.yolkFlat));
  yolk.position.y = 0.05 - (1 - a.yolkFlat) * 0.4;
  chalazae.scale.set(a.chal, a.chal, 0.6 + 0.4 * a.chal);
  chalazae.position.y = yolk.position.y - 0.05;
  bloom.visible = !washed;
  if (lab.values.cut >= 100 && lab.values.age !== "fresh") lab.complete("aircell");
  show();
}
function show(floatResult) {
  const a = effectiveAge();
  lab.hudLeft(a.name);
  lab.readout([
    { label: "Air cell", value: ["Small", "Bigger", "Large", "Very large"][AGE_ORDER.indexOf(lab.values.age)] },
    { label: "White", value: a.thick > 0.9 ? "Thick, holds together" : a.thick > 0.6 ? "Starting to thin" : "Thin and runny" },
    { label: "Bloom", value: lab.values.washed ? "Washed off" : "Still on", tone: lab.values.washed ? "" : "good" },
    { label: "Store it", value: lab.values.washed ? "In the fridge" : "Counter or fridge" },
    ...(floatResult ? [{ label: "Float test", value: floatResult, tone: floatResult === "Floats" ? "bad" : "good" }] : []),
  ]);
}

function setCut(v) {
  // 0% leaves it whole, 100% cuts it right down the middle
  plane.constant = 1.6 - 1.6 * (v / 100);
  if (v >= 100) {
    lab.complete("cut");
    if (lab.values.age !== "fresh") lab.complete("aircell");
  }
}

/* ----- float test ----- */
const glass = new THREE.Group();
const water = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 2.6, 40), ownMat(0x7fb7d4, { transparent: true, opacity: 0.35, depthWrite: false }));
water.position.y = 1.3;
const wall = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.25, 3.2, 40, 1, true), ownMat(0xeaf3f7, { transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false }));
wall.position.y = 1.6;
glass.add(water, wall);
glass.add(cyl(1.25, 1.25, 0.08, 0xdfe9ee, 0, 0.04, 0, 40));
glass.position.set(5, 0, 0);
glass.visible = false;
scene.add(glass);
const small = new THREE.Mesh(eggGeometry(0.28, 0.38, 32), ownMat(0xc98a55));
small.visible = false;
scene.add(small);
lab.tag(glass, "glass");

async function floatTest() {
  lab.clearLog();
  const a = effectiveAge();
  glass.visible = true;
  small.visible = true;
  small.material.color.set(0xc98a55);
  small.position.set(5, 4.2, 0);
  small.rotation.set(0, 0, Math.PI / 2);
  lab.flyTo({ target: [5, 1.6, 0], radius: 7.5, theta: 0.35, phi: 1.2 });
  lab.log(`A ${a.name.toLowerCase()} egg goes into a glass of cold water.`);
  const ends = {
    flat: { y: 0.36, rz: Math.PI / 2, text: "Sinks flat", say: "It sinks and lies flat. Fresh." },
    tilt: { y: 0.42, rz: Math.PI / 4, text: "Sinks, tilted", say: "It sinks and tilts up a little. Still good." },
    stand: { y: 0.48, rz: 0, text: "Stands up", say: "It stands on end at the bottom. The air cell has grown. Use it soon." },
    float: { y: 2.55, rz: 0.2, text: "Floats", say: "It floats. The air cell is huge. Toss it." },
  };
  const e = ends[lab.values.washed && a.float === "tilt" ? "stand" : a.float];
  const y0 = small.position.y;
  const rz0 = small.rotation.z;
  await lab.tween(2.2, (k) => {
    small.position.y = y0 + (e.y - y0) * k;
    small.rotation.z = rz0 + (e.rz - rz0) * k;
  });
  if (e.text === "Floats") {
    await lab.tween(1.4, (k, lin) => (small.position.y = e.y + Math.sin(lin * 9) * 0.04));
  }
  lab.log(e.say, e.text === "Floats" ? "bad" : "good");
  show(e.text);
  if (lab.values.age === "fresh") lab.complete("float");
  if (e.text === "Floats") lab.complete("floats");
}

function reset() {
  lab.clearLog();
  glass.visible = false;
  small.visible = false;
  lab.set("cut", 0, false);
  setCut(0);
  applyAge();
  lab.resetView();
}

lab.start({
  steps: [
    { id: "cut", title: "Cut it in half", text: "Slide the cut all the way and look at each layer." },
    { id: "aircell", title: "An older egg", text: "Cut an egg that's weeks old and compare the air cell and the white." },
    { id: "float", title: "Float a fresh egg", text: "Do the float test with a fresh egg." },
    { id: "floats", title: "One that floats", text: "Find an egg old enough to float." },
  ],
  parts: [
    { key: "shell", name: "Shell", text: "Mostly calcium carbonate, with thousands of tiny pores that let air in and moisture out." },
    { key: "bloom", name: "Bloom", text: "A thin natural coating that seals the pores. Unwashed eggs keep it. Washed eggs lose it and belong in the fridge." },
    { key: "membranes", name: "Membranes", text: "Two thin layers inside the shell. They separate at the blunt end to make the air cell." },
    { key: "aircell", name: "Air cell", text: "Small in a fresh egg. It grows as moisture leaves through the shell, which is why old eggs float." },
    { key: "thick", name: "Thick white", text: "Stands up tall around the yolk in a fresh egg and thins out with age." },
    { key: "thin", name: "Thin white", text: "The runny outer white. An old egg is mostly thin white." },
    { key: "chalazae", name: "Chalazae", text: "Twisted cords that hold the yolk in the middle. Prominent in fresh eggs, and safe to eat." },
    { key: "yolk", name: "Yolk", text: "Holds the fat and most of the vitamins. It flattens as the egg ages. The small pale spot on top is the germinal disc." },
    { key: "glass", name: "Float test", text: "Fresh eggs sink and lie flat. Older eggs tilt or stand on end. An egg that floats is too old to eat." },
  ],
  controls: [
    { type: "slider", key: "cut", name: "Cut", min: 0, max: 100, step: 5, value: 0, live: true, format: (v) => (v >= 100 ? "Halfway" : `${v}%`) },
    { type: "choice", key: "age", name: "Age", value: "fresh", live: true, options: AGE_ORDER.map((k) => ({ value: k, label: AGES[k].name })) },
    { type: "toggle", key: "washed", name: "Washed", on: "Bloom washed off", off: "Unwashed", value: false, live: true },
  ],
  actions: [{ id: "floatBtn", label: "Float test", run: floatTest }],
  onControl(key, v) {
    if (key === "cut") setCut(v);
    else applyAge();
  },
  reset,
});
setCut(0);
applyAge();
