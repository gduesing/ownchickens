// Coop Lab lesson: "How an egg is made".
// Follow a yolk down the oviduct as the white, membranes and shell go on.

import { createLab, THREE, clamp, ellipsoid, ownMat, tube } from "./engine.js";
import { makeGhostHen, eggGeometry } from "./models.js";

const lab = createLab({
  env: "studio",
  clock: false,
  view: { target: [0, 2.4, -0.2], radius: 9, theta: 1.3, phi: 1.3, minRadius: 2.5, maxRadius: 30 },
});
const { scene } = lab;

const S = 4.2;
const hen = makeGhostHen(0x8a5a35, 0.15);
hen.scale.setScalar(S);
scene.add(hen);
const body = hen.userData.body;
const add = (m, order = 3) => {
  m.renderOrder = order;
  body.add(m);
  return m;
};

/* ----- the reproductive tract, in the hen's own coordinates ----- */
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const PATH = {
  ovary: V(0.1, 0.8, 0.14),
  inf: [V(0.1, 0.74, 0.1), V(0.12, 0.66, 0.12)],
  mag: [V(0.12, 0.66, 0.12), V(-0.1, 0.6, 0.08), V(0.1, 0.54, 0.0), V(-0.08, 0.48, -0.08)],
  isth: [V(-0.08, 0.48, -0.08), V(0.06, 0.45, -0.18), V(0.0, 0.48, -0.27)],
  gland: [V(0.0, 0.48, -0.27), V(0.0, 0.52, -0.36)],
  out: [V(0.0, 0.52, -0.36), V(0, 0.58, -0.46), V(0, 0.62, -0.56)],
};
const ovary = new THREE.Group();
[[0, 0, 0, 0.05], [0.04, 0.03, -0.03, 0.035], [-0.03, 0.02, 0.03, 0.028], [0.02, -0.03, 0.04, 0.02], [-0.02, 0.05, -0.02, 0.016], [0.05, -0.01, 0.03, 0.012]].forEach(([x, y, z, r]) =>
  ovary.add(ellipsoid(r, 1, 1, 1, 0xf2b630, x, y, z, 2))
);
ovary.position.copy(PATH.ovary);
ovary.children.forEach((m) => (m.material = ownMat(0xf2b630, { roughness: 0.4 })));
add(ovary);
const funnel = add(new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.02, 0.08, 16, 1, true), ownMat(0xf0b0a0, { side: THREE.DoubleSide, transparent: true, opacity: 0.8 })));
funnel.position.copy(PATH.inf[0]).add(V(0, 0.01, 0));
const inf = add(tube(PATH.inf, 0.03, 0xf0b0a0, 20, { transparent: true, opacity: 0.55 }));
const mag = add(tube(PATH.mag, 0.05, 0xf4c7b8, 60, { transparent: true, opacity: 0.45 }));
const isth = add(tube(PATH.isth, 0.045, 0xe6a596, 40, { transparent: true, opacity: 0.45 }));
const gland = add(ellipsoid(0.08, 0.9, 0.9, 1.4, 0xd88f80, 0, 0.5, -0.32));
gland.material = ownMat(0xd88f80, { transparent: true, opacity: 0.4 });
const out = add(tube(PATH.out, 0.04, 0xd99b85, 30, { transparent: true, opacity: 0.5 }));

lab.tag(ovary, "ovary");
lab.tag(inf, "inf");
lab.tag(mag, "mag");
lab.tag(isth, "isth");
lab.tag(gland, "gland");
lab.tag(out, "vent");

/* ----- the egg as it's built ----- */
const egg = new THREE.Group();
const yolk = ellipsoid(0.045, 1, 1, 1, 0xf2b630, 0, 0, 0, 2);
yolk.material = ownMat(0xf2b630, { roughness: 0.35 });
const white = new THREE.Mesh(eggGeometry(), ownMat(0xfffdf2, { transparent: true, opacity: 0, roughness: 0.1, depthWrite: false }));
const membrane = new THREE.Mesh(eggGeometry(0.077, 0.102), ownMat(0xf5f1e6, { transparent: true, opacity: 0, wireframe: true }));
const shellIn = new THREE.Mesh(eggGeometry(0.078, 0.103), ownMat(0xf4efe4, { transparent: true, opacity: 0, side: THREE.BackSide }));
const shellOut = new THREE.Mesh(eggGeometry(0.079, 0.104), ownMat(0xf4efe4, { transparent: true, opacity: 0, roughness: 0.55 }));
egg.add(yolk, white, membrane, shellIn, shellOut);
egg.children.forEach((m) => (m.renderOrder = 5));
egg.visible = false;
body.add(egg);

const COLORS = {
  white: { out: 0xf4efe4, in: 0xf4efe4, name: "White" },
  brown: { out: 0xb56a3a, in: 0xf2eadb, name: "Brown" },
  blue: { out: 0x9fd0cf, in: 0x9fd0cf, name: "Blue" },
};

const state = { hours: 0, stage: "Waiting on the ovary" };
const hoursText = (h) => (h < 1 ? `${Math.round(h * 60)} min` : `${Math.floor(h)} h ${Math.round((h % 1) * 60)} min`);
function show(done = false) {
  const c = COLORS[lab.values.color];
  lab.hudLeft(hoursText(state.hours).replace(/ 0 min$/, ""));
  lab.readout([
    { label: "Time", value: hoursText(state.hours) },
    { label: "Stage", value: state.stage },
    { label: "Shell", value: !done ? "Not yet" : lab.values.calcium ? "Strong" : "Thin and soft", tone: !done ? "" : lab.values.calcium ? "good" : "bad" },
    { label: "Inside of the shell", value: done ? COLORS[lab.values.color].in === c.out ? c.name : "White" : "Not yet" },
  ]);
}

// carry the egg along a path, pointed the way it's going
async function along(points, seconds, hours, stage, part, build) {
  state.stage = stage;
  lab.flash(part, 0xe8c06f, Math.min(2.5, seconds));
  lab.selectPart(part);
  const curve = new THREE.CatmullRomCurve3(points);
  const h0 = state.hours;
  const up = new THREE.Vector3(0, 1, 0);
  await lab.tween(seconds, (k, lin) => {
    egg.position.copy(curve.getPoint(lin));
    const tan = curve.getTangent(Math.min(0.999, lin));
    // the narrow end leads, so the egg points back along the tube
    egg.quaternion.setFromUnitVectors(up, tan.clone().negate());
    state.hours = h0 + hours * lin;
    build?.(lin);
    show();
  });
}

async function makeEgg() {
  lab.clearLog();
  const c = COLORS[lab.values.color];
  const calcium = lab.values.calcium;
  state.hours = 0;
  white.material.opacity = 0;
  white.scale.setScalar(0.45);
  membrane.material.opacity = 0;
  shellIn.material.opacity = 0;
  shellOut.material.opacity = 0;
  shellOut.material.color.set(0xf4efe4);
  shellIn.material.color.set(0xf4efe4);
  egg.visible = true;
  egg.position.copy(PATH.ovary);
  lab.flyTo({ target: [0.5, 3.2, 0.4], radius: 5, theta: 1.35, phi: 1.3 });
  state.stage = "Ovary";
  lab.log("A ripe yolk is released from the ovary. Hens are born with thousands of tiny yolks.");
  await lab.wait(1);
  await along([PATH.ovary, ...PATH.inf], 1.6, 0.4, "Infundibulum", "inf");
  lab.log("The infundibulum catches the yolk. If there's a rooster, this is where it would be fertilized.");
  lab.flyTo({ target: [0, 2.2, 0], radius: 5, theta: 1.35, phi: 1.3 });
  await along(PATH.mag, 3.6, 3, "Magnum", "mag", (k) => {
    white.material.opacity = 0.35 * k;
    white.scale.setScalar(0.45 + 0.55 * k);
  });
  lab.log("In the magnum, about 3 hours, the white is wrapped around the yolk.");
  await along(PATH.isth, 2.2, 1.25, "Isthmus", "isth", (k) => (membrane.material.opacity = 0.5 * k));
  lab.log("The isthmus adds two thin membranes, the ones you peel off a boiled egg.");
  lab.flyTo({ target: [0, 2.1, -1.3], radius: 5, theta: 1.3, phi: 1.3 });
  // the shell gland: about 20 hours
  state.stage = "Shell gland";
  lab.flash("gland", 0xe8c06f, 2.5);
  lab.selectPart("gland");
  const h0 = state.hours;
  const mid = new THREE.CatmullRomCurve3(PATH.gland).getPoint(0.6);
  const white0 = new THREE.Color(0xf4efe4);
  const inside = new THREE.Color(c.in);
  const outside = new THREE.Color(c.out);
  let said = false;
  await lab.tween(6, (k, lin) => {
    egg.position.lerp(mid, Math.min(1, lin * 4));
    state.hours = h0 + 20.75 * lin;
    const full = calcium ? 0.95 : 0.4;
    shellIn.material.opacity = full * lin;
    shellOut.material.opacity = full * lin;
    // blue goes on with the shell itself; brown is painted on in the last few hours
    if (lab.values.color === "blue") {
      shellOut.material.color.copy(white0).lerp(outside, lin);
      shellIn.material.color.copy(white0).lerp(inside, lin);
    } else if (lab.values.color === "brown" && lin > 0.8) {
      shellOut.material.color.copy(white0).lerp(outside, (lin - 0.8) / 0.2);
      if (!said) {
        said = true;
        lab.log("In the last few hours, brown pigment is painted onto the outside of the shell.");
      }
    }
    show();
  });
  lab.log(calcium ? "About 20 hours in the shell gland builds the shell from calcium, then a thin coating called the bloom." : "Short on calcium, the shell gland can only build a thin shell.", calcium ? "" : "bad");
  await along(PATH.out, 1.4, 0.2, "Laid", "vent");
  // laid: drop it into a nest under her
  state.stage = "Laid";
  const world = egg.getWorldPosition(new THREE.Vector3());
  const q = egg.getWorldQuaternion(new THREE.Quaternion());
  body.remove(egg);
  scene.add(egg);
  egg.position.copy(world);
  egg.quaternion.copy(q);
  egg.scale.setScalar(S);
  const from = world.clone();
  const to = new THREE.Vector3(world.x, 0.35, world.z - 0.5);
  await lab.tween(0.8, (k) => egg.position.lerpVectors(from, to, k));
  egg.rotation.set(0, 0, Math.PI / 2);
  show(true);
  lab.complete("whole");
  if (!calcium) {
    lab.toast("A thin, soft shell. Layer feed plus oyster shell on the side gives her the calcium she needs.", "bad", 5);
    lab.complete("thin");
  } else if (lab.values.color === "blue") {
    lab.toast("Blue goes all the way through the shell. Crack it and the inside is blue too.", "good", 5);
    lab.complete("blue");
  } else if (lab.values.color === "brown") {
    lab.toast("Brown is only on the outside. The inside of a brown shell is white.", "good", 5);
    lab.complete("brown");
  } else {
    lab.toast(`About ${Math.round(state.hours)} hours from yolk to egg. Most hens lay one about every 25 to 26 hours.`, "good", 5);
  }
  lab.flyTo({ target: [to.x, 1.2, to.z], radius: 5, theta: 1.0, phi: 1.1 });
}

function reset() {
  lab.clearLog();
  if (egg.parent !== body) {
    scene.remove(egg);
    body.add(egg);
    egg.scale.setScalar(1);
  }
  egg.visible = false;
  state.hours = 0;
  state.stage = "Waiting on the ovary";
  show();
  lab.resetView();
}

lab.start({
  steps: [
    { id: "whole", title: "Yolk to egg", text: "Make an egg and follow it all the way through." },
    { id: "brown", title: "A brown egg", text: "Make a brown egg. Watch when the color goes on." },
    { id: "blue", title: "A blue egg", text: "Make a blue egg and compare." },
    { id: "thin", title: "Short on calcium", text: "Make an egg with too little calcium." },
  ],
  parts: [
    { key: "ovary", name: "Ovary", text: "A cluster of yolks at every size. One ripens and is released about once a day." },
    { key: "inf", name: "Infundibulum", text: "The funnel that catches the yolk. About 15 to 30 minutes. Fertilization happens here if there's a rooster." },
    { key: "mag", name: "Magnum", text: "The longest part. About 3 hours, adding the white (albumen)." },
    { key: "isth", name: "Isthmus", text: "About 1 1/4 hours, adding the two shell membranes." },
    { key: "gland", name: "Shell gland", text: "About 20 hours building the shell from calcium, then color and the bloom." },
    { key: "vent", name: "Vent", text: "The egg comes out here, usually in the morning." },
  ],
  controls: [
    { type: "choice", key: "color", name: "Shell color", value: "brown", options: [{ value: "white", label: "White" }, { value: "brown", label: "Brown" }, { value: "blue", label: "Blue" }] },
    { type: "toggle", key: "calcium", name: "Calcium", on: "Layer feed and oyster shell", off: "Not enough", value: true },
  ],
  actions: [{ id: "makeBtn", label: "Make an egg", run: makeEgg }],
  onControl: () => show(),
  reset,
});
show();
